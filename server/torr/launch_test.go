package torr

import (
	"net/http"
	"net/http/httptest"
	"server/torr/state"
	"strings"
	"testing"
	"time"
)

func TestEarlyPrefix(t *testing.T) {
	for _, c := range []struct {
		mode  string
		head  int64
		ms    int
		heavy bool
		want  int64
	}{
		{"fast", 3, 100, false, 0}, {"fast", 4, 2000, false, 4}, {"fast", 4, 2001, false, 0},
		{"balanced", 4, 100, false, 0}, {"balanced", 8, 4000, false, 8}, {"balanced", 8, 4001, false, 0},
		{"stable", 16, 1, false, 0}, {"fast", 8, 100, true, 0}, {"other", 8, 100, false, 0},
	} {
		got := earlyBytes(c.mode, c.head<<20, time.Duration(c.ms)*time.Millisecond, c.heavy)
		if got != c.want<<20 {
			t.Errorf("%+v: %d", c, got)
		}
	}
}
func TestHTTPStartupMetrics(t *testing.T) {
	tr := &Torrent{launch: &launchRun{file: 5, began: time.Now(), Startup: state.Startup{FirstMS: -1, GetMS: -1}}}
	serve := func(id int, method, span string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://localhost/test", nil)
		if span != "" {
			r.Header.Set("Range", span)
		}
		w := httptest.NewRecorder()
		http.ServeContent(tr.trace(id, r, w), r, "test.mp4", time.Time{}, strings.NewReader("0123456789"))
		return w
	}
	serve(4, "GET", "")
	serve(5, "HEAD", "")
	if tr.launch.GetMS != -1 || tr.launch.FirstMS != -1 {
		t.Fatal("HEAD or other file attributed to playback")
	}
	w := serve(5, "GET", "bytes=3-5")
	if w.Code != 206 || w.Body.String() != "345" || w.Header().Get("Content-Range") != "bytes 3-5/10" {
		t.Fatal("broken range")
	}
	snap := tr.launchSnapshot()
	if snap.FirstMS < 0 || snap.GetMS < 0 || snap.Gets != 1 || snap.Heads != 1 || snap.Ranges != 1 || snap.Errors != 0 {
		t.Fatal(snap)
	}
	if serve(5, "GET", "bytes=20-30").Code != 416 || tr.launch.Errors != 1 || snap.Errors != 0 {
		t.Fatal("failed range or snapshot")
	}
	if serve(5, "GET", "").Body.String() != "0123456789" {
		t.Fatal("full body changed")
	}
}
