package torr

import (
	"net/http"
	"server/torr/state"
	"time"
)

// All mutable fields are protected by the owning Torrent.muTorrent.
type launchRun struct {
	state.Startup
	file     int
	began    time.Time
	firstGet time.Time
}

func (t *Torrent) launchSnapshot() *state.Startup {
	if t.launch == nil {
		return nil
	}
	s := t.launch.Startup
	return &s
}

func earlyBytes(mode string, head int64, elapsed time.Duration, heavy bool) int64 {
	if heavy || elapsed <= 0 {
		return 0
	}
	var threshold int64
	switch mode {
	case "fast":
		threshold = 4 << 20
	case "balanced":
		threshold = 8 << 20
	default:
		return 0
	}
	// Check the measured contiguous prefix rate, never aggregate cache occupancy.
	if head >= threshold && elapsed <= time.Duration(head)*time.Second/(2<<20) {
		return threshold
	}
	return 0
}

type streamTrace struct {
	http.ResponseWriter
	t         *Torrent
	run       *launchRun
	requested time.Time
	sent      bool
}

func (t *Torrent) trace(file int, req *http.Request, w http.ResponseWriter) http.ResponseWriter {
	t.muTorrent.Lock()
	defer t.muTorrent.Unlock()
	r := t.launch
	if r == nil || r.file != file {
		return w
	}
	if req.Method == "HEAD" {
		r.Heads++
		return w
	}
	if req.Method != "GET" {
		return w
	}
	now := time.Now()
	r.Gets++
	if req.Header.Get("Range") != "" {
		r.Ranges++
	}
	if r.firstGet.IsZero() {
		r.firstGet = now
		r.GetMS = now.Sub(r.began).Milliseconds()
	}
	return &streamTrace{ResponseWriter: w, t: t, run: r, requested: now}
}

func (w *streamTrace) WriteHeader(code int) {
	if code >= 400 {
		w.t.muTorrent.Lock()
		w.run.Errors++
		w.t.muTorrent.Unlock()
		w.sent = true
	}
	w.ResponseWriter.WriteHeader(code)
}
func (w *streamTrace) Write(p []byte) (int, error) {
	n, err := w.ResponseWriter.Write(p)
	if !w.sent && n > 0 {
		w.sent = true
		now := time.Now()
		w.t.muTorrent.Lock()
		if w.run.FirstMS < 0 {
			w.run.FirstMS = now.Sub(w.run.firstGet).Milliseconds()
		}
		w.run.MaxMS = max(w.run.MaxMS, now.Sub(w.requested).Milliseconds())
		w.t.muTorrent.Unlock()
	}
	return n, err
}
