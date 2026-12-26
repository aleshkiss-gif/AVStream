package torr

import (
	"testing"
	"time"
)

func TestStartupPolicy(t *testing.T) {
	for _, tc := range []struct {
		name                string
		length, limit, want int64
	}{
		{"movie.mkv", 1024, 32, 16}, {"movie.2160p.mp4", 1024, 32, 32},
		{"film.4K.mkv", 1000, 32, 32}, {"film.UHD.mkv", 512, 32, 32},
		{"large", 8192, 32, 32}, {"custom", 1024, 6, 6}, {"clip", 3, 32, 3},
	} {
		if got := startupBudget(tc.name, tc.length<<20, tc.limit<<20); got != tc.want<<20 {
			t.Errorf("%s: %d", tc.name, got)
		}
	}
	if !fastStart(2<<30, 6<<20, 2*time.Second) || fastStart(3<<30, 6<<20, time.Second) || fastStart(1<<30, 5<<20, time.Second) || fastStart(1<<30, 6<<20, 3*time.Second) {
		t.Fatal("fast start boundary")
	}
}
