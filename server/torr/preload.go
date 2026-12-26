package torr

import (
	"context"
	"fmt"
	"io"
	"strconv"
	"strings"
	"sync"
	"time"

	"server/ffprobe"

	"server/log"
	"server/settings"
	"server/torr/state"
	utils2 "server/utils"

	"github.com/anacrolix/torrent"
)

// Retain the configured budget for UHD or large files. Never raise a user's limit.
func startupBudget(path string, length, limit int64) int64 {
	name := strings.ToLower(path)
	if length >= 8<<30 || strings.Contains(name, "2160") || strings.Contains(name, "4k") || strings.Contains(name, "uhd") || strings.Contains(name, "4320") {
		return min(length, limit)
	}
	return min(length, limit, 16<<20)
}

func fastStart(length, read int64, elapsed time.Duration) bool {
	return length <= 2<<30 && read >= 6<<20 && elapsed <= 2*time.Second
}

func (t *Torrent) Preload(index int, size int64) {
	t.preload(index, size, "", 0)
}

func (t *Torrent) preload(index int, size int64, mode string, id int64) {
	if size <= 0 {
		return
	}

	t.muTorrent.Lock()
	waiting := t.Stat == state.TorrentGettingInfo
	t.muTorrent.Unlock()
	if waiting {
		if !t.WaitInfo() {
			return
		}
		// wait change status
		time.Sleep(100 * time.Millisecond)
	}

	t.muTorrent.Lock()
	if t.Stat != state.TorrentWorking || t.Torrent == nil {
		t.muTorrent.Unlock()
		return
	}
	// drop() (Close, "drop all torrents" in SetSettings) sets t.Torrent to nil at any moment,
	// and "drop all torrents" leaves Stat as is. Use only this pointer below: it stays valid after Drop.
	torrent := t.Torrent
	var run *launchRun
	if id > 0 {
		run = &launchRun{file: index, began: time.Now(), Startup: state.Startup{ID: id, Mode: mode, GetMS: -1, FirstMS: -1, FullMS: -1}}
		run.Capacity = int64(settings.BTsets.CacheSize)
	}
	t.launch = run
	t.Stat = state.TorrentPreload
	t.muTorrent.Unlock()

	defer func() {
		t.muTorrent.Lock()
		if t.Stat == state.TorrentPreload {
			t.Stat = state.TorrentWorking
		}
		t.muTorrent.Unlock()
		// Очистка по окончании прелоада
		t.BitRate = ""
		t.DurationSeconds = 0
	}()

	file := t.findFileIndex(torrent, index)
	if file == nil {
		if run != nil || len(torrent.Files()) == 0 {
			return
		}
		file = torrent.Files()[0]
	}

	budget := startupBudget(file.Path(), file.Length(), size)
	if mode == "stable" {
		budget = min(file.Length(), size)
	}
	adaptive := budget < size && budget == 16<<20 && file.Length() > budget
	size = budget
	t.muTorrent.Lock()
	t.PreloadSize = size
	t.muTorrent.Unlock()

	if torrent.Info() == nil {
		return
	}

	timeout := time.Second * time.Duration(settings.BTsets.TorrentDisconnectTimeout)
	if timeout > time.Minute {
		timeout = time.Minute
	}

	// Create a stop channel for the logging goroutine
	logStopChan := make(chan struct{})
	defer close(logStopChan) // Ensure logging stops when function returns

	// Запуск лога в отдельном потоке
	go func(stopChan <-chan struct{}) {
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-ticker.C:
				t.muTorrent.Lock()
				stat := t.Stat
				t.muTorrent.Unlock()

				if stat != state.TorrentPreload {
					return
				}
				st := torrent.Stats()
				statStr := fmt.Sprint(file.Torrent().InfoHash().HexString(), " ",
					utils2.Format(float64(t.PreloadedBytes)), " / ",
					utils2.Format(float64(t.PreloadSize)), " Speed: ",
					utils2.Format(t.DownloadSpeed), " Peers: ",
					st.ActivePeers, " / ",
					st.TotalPeers, " [ Seeds: ",
					st.ConnectedSeeders, " ]")
				log.TLogln("Preload:", statStr)
				t.AddExpiredTime(timeout)
			case <-stopChan:
				return
			}
		}
	}(logStopChan)

	if ffprobe.Exists() {
		link := settings.LoopbackBaseURL() + "/play/" + torrent.InfoHash().HexString() + "/" + strconv.Itoa(index)
		if data, err := ffprobe.ProbeUrl(link); err == nil {
			t.BitRate = data.Format.BitRate
			t.DurationSeconds = data.Format.DurationSeconds
		}
	}

	// Check if torrent was closed
	t.muTorrent.Lock()
	isClosed := t.Stat == state.TorrentClosed
	t.muTorrent.Unlock()

	if isClosed {
		log.TLogln("End preload: torrent closed")
		return
	}

	// startend -> 8/16 MB
	startend := torrent.Info().PieceLength
	if startend < 8<<20 {
		startend = 8 << 20
	}
	if adaptive {
		startend = 2 << 20
	}
	if size <= startend || size == file.Length() {
		startend = 0
	}

	readerStart := file.NewReader()
	if readerStart == nil {
		log.TLogln("End preload: null reader")
		return
	}
	defer readerStart.Close()

	readerStart.SetResponsive()
	// The catalog WebView closes its connection during early handoff. Let both
	// reads finish in parallel with playback, but bound their lifetime.
	ctx := context.Background()
	if run != nil {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 120*time.Second)
		defer cancel()
	}
	readerStart.SetReadahead(0)
	readerStartEnd := size - startend

	if readerStartEnd < 0 {
		// Если конец начального ридера оказался за началом
		readerStartEnd = size
	}
	if readerStartEnd > file.Length() {
		// Если конец начального ридера оказался после конца файла
		readerStartEnd = file.Length()
	}

	readerEndStart := file.Length() - startend
	readerEndEnd := file.Length()

	var wg sync.WaitGroup
	var preloadErr error
	// Give the header first priority, then fetch the index at the tail concurrently.
	header := make(chan struct{})
	var once sync.Once
	startTail := func() { once.Do(func() { close(header) }) }
	if run == nil {
		startTail()
	}

	// Start end range preload if needed
	if startend > 0 && readerEndStart > readerStartEnd {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-header

			// Check if we should still preload
			t.muTorrent.Lock()
			shouldPreload := t.Stat == state.TorrentPreload
			t.muTorrent.Unlock()

			if !shouldPreload {
				return
			}

			readerEnd := file.NewReader()
			if readerEnd == nil {
				log.TLogln("Err preload: null reader")
				preloadErr = fmt.Errorf("null reader for end range")
				return
			}
			defer readerEnd.Close() // Ensure reader is always closed

			readerEnd.SetResponsive()
			readerEnd.SetReadahead(0)

			_, err := readerEnd.Seek(readerEndStart, io.SeekStart)
			if err != nil {
				log.TLogln("Err preload seek:", err)
				preloadErr = err
				return
			}

			offset := readerEndStart
			tmp := make([]byte, 32768)
			for offset < readerEndEnd {
				n, err := readerEnd.ReadContext(ctx, tmp[:min(int64(len(tmp)), readerEndEnd-offset)])
				offset += int64(n)
				if err != nil {
					if err != io.EOF || offset < readerEndEnd {
						log.TLogln("Err preload read:", err)
						preloadErr = err
					}
					break
				}

				// Check if we should continue
				t.muTorrent.Lock()
				shouldContinue := t.Stat == state.TorrentPreload
				t.muTorrent.Unlock()

				if !shouldContinue {
					break
				}
			}
		}()
	}

	// Main preload section
	pieceLength := torrent.Info().PieceLength
	readahead := pieceLength * 4
	if readerStartEnd < readahead {
		readahead = 0
	}
	readerStart.SetReadahead(readahead)

	offset := int64(0)
	tmp := make([]byte, 32768)
	started := time.Now()
	for offset < readerStartEnd {
		// Check if we should continue
		t.muTorrent.Lock()
		shouldContinue := t.Stat == state.TorrentPreload
		t.muTorrent.Unlock()

		if !shouldContinue {
			log.TLogln("Preload cancelled")
			break
		}

		n, err := readerStart.ReadContext(ctx, tmp[:min(int64(len(tmp)), readerStartEnd-offset)])
		offset += int64(n)
		if offset >= 512<<10 {
			startTail()
		}
		if err != nil && offset < readerStartEnd {
			if err != io.EOF {
				log.TLogln("Error preload:", err)
			}
			break
		}
		if run != nil {
			t.muTorrent.Lock()
			run.Head = offset
			if run.Early == 0 && adaptive {
				run.Early = earlyBytes(mode, offset, time.Since(started), false)
			}
			t.muTorrent.Unlock()
		}
		if run == nil && adaptive && fastStart(file.Length(), offset, time.Since(started)) {
			t.muTorrent.Lock()
			t.PreloadSize = 8 << 20
			t.muTorrent.Unlock()
			break
		}

		if readahead > 0 && readerStartEnd-(offset+int64(len(tmp))) < readahead {
			readahead = 0
			readerStart.SetReadahead(0)
		}
	}

	// Wait for end range preload to complete
	startTail()
	wg.Wait()

	// Check if end range preload failed
	if preloadErr != nil {
		log.TLogln("End range preload failed:", preloadErr)
	}

	// Final log
	t.muTorrent.Lock()
	finalStat := t.Stat
	if run != nil && preloadErr == nil && finalStat == state.TorrentPreload && offset >= readerStartEnd {
		run.Done = true
		run.FullMS = time.Since(run.began).Milliseconds()
	}
	t.muTorrent.Unlock()

	if finalStat == state.TorrentPreload {
		st := torrent.Stats()
		log.TLogln("End preload:", file.Torrent().InfoHash().HexString(),
			"Peers:", st.ActivePeers, "/",
			st.TotalPeers, "[ Seeds:",
			st.ConnectedSeeders, "]")
	}
}

func (t *Torrent) findFileIndex(torrent *torrent.Torrent, index int) *torrent.File {
	st := t.Status()
	var stFile *state.TorrentFileStat
	for _, f := range st.FileStats {
		if index == f.Id {
			stFile = f
			break
		}
	}
	if stFile == nil {
		return nil
	}
	for _, file := range torrent.Files() {
		if file.Path() == stFile.Path {
			return file
		}
	}
	return nil
}
