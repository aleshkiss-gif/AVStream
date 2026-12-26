package state

// Correlate playback readiness with the current file selection only.
type Startup struct {
	ID    int64  `json:"id"`
	Mode  string `json:"mode"`
	Head  int64  `json:"head"`
	Early int64  `json:"early"`
	Done  bool   `json:"done"`
}
