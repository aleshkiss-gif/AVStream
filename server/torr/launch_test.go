package torr

import (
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
