package utp

import (
	"fmt"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

// AVStream: the reader must never wait for the uTP package-wide lock.
const appDir = "/sdcard/Android/data/ru.aleshkiss.avstream/files/"
const maxSlots = 8192

type inbox struct {
	packets                  chan read
	limit, used, peak, drops atomic.Int64
}

func queueSize(input string) int64 {
	first, _, _ := strings.Cut(input, " ")
	switch first {
	case "224":
		return 224 << 10
	case "1024":
		return 1 << 20
	case "2048":
		return 2 << 20
	case "6144":
		return 6 << 20
	case "8192":
		return 8 << 20
	case "10240":
		return 10 << 20
	case "12288":
		return 12 << 20
	default:
		return 4 << 20
	}
}
func newInbox(size int64) *inbox {
	q := &inbox{packets: make(chan read, maxSlots)}
	q.limit.Store(size)
	return q
}

// Single producer. Keep the existing single payload copy for retained packets.
func (q *inbox) offer(b []byte, addr net.Addr) {
	n := int64(len(b))
	if len(q.packets) == cap(q.packets) || q.used.Load()+n > q.limit.Load() {
		q.drops.Add(1)
		return
	}
	total := q.used.Add(n)
	if total > q.peak.Load() {
		q.peak.Store(total)
	}
	q.packets <- read{append([]byte(nil), b...), addr}
}
func (q *inbox) configure(done <-chan struct{}, dir string) {
	t := time.NewTicker(3 * time.Second)
	defer t.Stop()
	prev := ""
	for {
		request, err := os.ReadFile(dir + "udp.request")
		if err == nil && len(request) > 0 {
			q.limit.Store(queueSize(string(request)))
		}
		size := q.limit.Load()
		unit := fmt.Sprintf("%d МиБ", size>>20)
		if size < 1<<20 {
			unit = "224 КиБ"
		}
		msg := fmt.Sprintf("Очередь %s   ·   Потери в очереди %d", unit, q.drops.Load())
		if msg != prev {
			if os.WriteFile(dir+"udp.check", []byte(msg), 0600) == nil {
				prev = msg
			}
		}
		select {
		case <-done:
			return
		case <-t.C:
		}
	}
}

// Linux doubles SO_RCVBUF for accounting. Avoid shrinking an inherited buffer.
func receiveSize(pc *net.UDPConn) (size int) {
	raw, err := pc.SyscallConn()
	if err != nil {
		return
	}
	_ = raw.Control(func(fd uintptr) {
		size, _ = syscall.GetsockoptInt(int(fd), syscall.SOL_SOCKET, syscall.SO_RCVBUF)
	})
	return
}
func tuneSocket(pc *net.UDPConn) {
	if size := receiveSize(pc); size > 0 && size < 512<<10 {
		_ = pc.SetReadBuffer(256 << 10)
	}
}
func (s *Socket) avReader(pc *net.UDPConn) {
	tuneSocket(pc)
	request, _ := os.ReadFile(appDir + "udp.request")
	q := newInbox(queueSize(string(request)))
	done := make(chan struct{})
	defer close(done)
	// Do not reduce a large inherited receive buffer. Leave global settings intact.
	if a, ok := pc.LocalAddr().(*net.UDPAddr); ok && a.IP.To4() != nil {
		go q.configure(done, appDir)
	}
	var readErr error
	go func() {
		defer s.wgReadWrite.Done()
		defer close(q.packets)
		var buf [maxRecvSize]byte
		for {
			n, from, err := pc.ReadFrom(buf[:])
			if err != nil {
				readErr = err
				return
			}
			q.offer(buf[:n], from)
		}
	}()
	for r := range q.packets {
		q.used.Add(-int64(len(r.data)))
		mu.Lock()
		if s.destroyed.IsSet() {
			mu.Unlock()
			return
		}
		s.handleReceivedPacket(r)
		mu.Unlock()
	}
	mu.Lock()
	defer mu.Unlock()
	if !s.destroyed.IsSet() {
		s.ReadErr = readErr
		s.destroy()
	}
}
