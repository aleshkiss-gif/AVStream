package utp

import (
	"encoding/binary"
	"net"
	"os"
	"testing"
	"time"
)

func TestAvLimit(t *testing.T) {
	q := newInbox(4 << 20)
	b := make([]byte, 1024)
	for i := 0; i < 4097; i++ {
		binary.BigEndian.PutUint32(b, uint32(i))
		q.offer(b, nil)
	}
	if len(q.packets) != 4096 || q.drops.Load() != 1 || q.peak.Load() != 4194304 {
		t.Fatal("limit")
	}
	q.limit.Store(224 << 10)
	q.offer(b, nil)
	if q.drops.Load() != 2 {
		t.Fatal("shrink")
	}
	for i := 0; i < 4096; i++ {
		r := <-q.packets
		q.used.Add(-int64(len(r.data)))
		if binary.BigEndian.Uint32(r.data) != uint32(i) {
			t.Fatal("order or reuse")
		}
	}
	q.offer(b, nil)
	if q.used.Load() != 1024 {
		t.Fatal("resume")
	}
	if queueSize("12288 abc") != 12<<20 || queueSize("-1 abc") != 4<<20 || queueSize("224 abc") != 224<<10 {
		t.Fatal("request")
	}
	z := newInbox(4 << 20)
	for i := 0; i < maxSlots+1; i++ {
		z.offer(nil, nil)
	}
	if z.drops.Load() != 1 {
		t.Fatal("slot cap")
	}
}
func TestAvShutdown(t *testing.T) {
	for i := 0; i < 16; i++ {
		s, e := NewSocket("udp4", "127.0.0.1:0")
		if e != nil {
			t.Fatal(e)
		}
		if e = s.CloseNow(); e != nil {
			t.Fatal(e)
		}
	}
}
func TestAvBurst(t *testing.T) {
	// Both receivers get identical data while the protocol consumer is stalled.
	for _, queued := range []bool{false, true} {
		dst, e := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
		if e != nil {
			t.Fatal(e)
		}
		src, e := net.DialUDP("udp4", nil, dst.LocalAddr().(*net.UDPAddr))
		if e != nil {
			t.Fatal(e)
		}
		q := newInbox(4 << 20)
		done := make(chan struct{})
		read := func() {
			defer close(done)
			var b [maxRecvSize]byte
			for {
				n, a, err := dst.ReadFrom(b[:])
				if err != nil {
					return
				}
				q.offer(b[:n], a)
			}
		}
		if queued {
			go read()
		}
		b := make([]byte, 1300)
		for i := 0; i < 2400; i++ {
			binary.BigEndian.PutUint32(b, uint32(i))
			if _, err := src.Write(b); err != nil {
				t.Fatal(err)
			}
			if i%12 == 11 {
				time.Sleep(time.Millisecond)
			}
		}
		if !queued {
			go read()
		}
		dst.SetReadDeadline(time.Now().Add(120 * time.Millisecond))
		<-done
		src.Close()
		dst.Close()
		t.Logf("queue=%t received=%d/2400 peak=%d drops=%d", queued, len(q.packets), q.peak.Load(), q.drops.Load())
		if queued && len(q.packets) < 2300 {
			t.Fatal("lost too many packets")
		}
	}
}
func TestAvConfig(t *testing.T) {
	dir := t.TempDir() + string(os.PathSeparator)
	if err := os.WriteFile(dir+"udp.request", []byte("6144 abc"), 0600); err != nil {
		t.Fatal(err)
	}
	q := newInbox(4 << 20)
	done := make(chan struct{})
	close(done)
	q.configure(done, dir)
	if q.limit.Load() != 6<<20 {
		t.Fatal("read")
	}
	if b, e := os.ReadFile(dir + "udp.check"); e != nil || len(b) == 0 {
		t.Fatal("report")
	}
}

func TestAvSocketSize(t *testing.T) {
	c, e := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	before := receiveSize(c)
	tuneSocket(c)
	after := receiveSize(c)
	t.Logf("kernel before=%d after=%d", before, after)
	if after < before || after < 512<<10 {
		t.Fatal("unexpected receive limit")
	}
}
