package state

// Never include a URL, a filename, a peer address or the magnet in timing records.
type Startup struct {
	Capacity int64  `json:"capacity"`
	ID       int64  `json:"id"`
	Mode     string `json:"mode"`
	Head     int64  `json:"head"`
	Early    int64  `json:"early"`
	Done     bool   `json:"done"`
	FullMS   int64  `json:"full_ms"`
	GetMS    int64  `json:"get_ms"`
	FirstMS  int64  `json:"first_ms"`
	MaxMS    int64  `json:"max_ms"`
	Heads    int    `json:"heads"`
	Gets     int    `json:"gets"`
	Ranges   int    `json:"ranges"`
	Errors   int    `json:"errors"`
}
