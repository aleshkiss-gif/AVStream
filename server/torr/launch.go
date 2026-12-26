package torr

import (
	"server/torr/state"
	"time"
)

// All mutable fields are protected by the owning Torrent.muTorrent.
func (t *Torrent) launchSnapshot() *state.Startup {
	if t.launch == nil {
		return nil
	}
	s := *t.launch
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
