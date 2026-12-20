// This function is also embedded in the WebView by source, without imports.
export function parseMagnet(input) {
  if (typeof input !== 'string' || input.length > 65536 ||
      !/^magnet:\?/i.test(input) || /[#\x00-\x1f\x7f-\x9f\ud800-\udfff]/u.test(input)) return null

  function fromBase32(value) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
    let bits = 0, buffer = 0, hex = ''
    for (const ch of value.toUpperCase()) {
      buffer = (buffer << 5) | alphabet.indexOf(ch)
      bits += 5
      while (bits >= 4) {
        bits -= 4
        hex += ((buffer >>> bits) & 15).toString(16)
      }
      buffer &= (1 << bits) - 1
    }
    return hex
  }

  let hash = '', alternate = '', name = ''
  try {
    // Split before decoding so escaped delimiters remain part of the value.
    for (const field of input.slice(8).split('&')) {
      if (!field) continue
      const sep = field.indexOf('=')
      if (sep < 1) return null
      const key = decodeURIComponent(field.slice(0, sep)).toLowerCase()
      if (!/^[a-z0-9_.-]+$/.test(key) || key.startsWith('xt.')) return null
      const value = decodeURIComponent(field.slice(sep + 1).replace(/\+/g, ' '))
      if (key === 'xt') {
        // A hybrid torrent may also indicate a v2 SHA-256 multihash.
        if (/^urn:btmh:1220[0-9a-f]{64}$/i.test(value)) {
          if (alternate && alternate !== value.toLowerCase()) return null
          alternate = value.toLowerCase()
          continue
        }
        const match = /^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i.exec(value)
        if (!match) return null
        const id = match[1]
        const next = id.length === 40 ? id.toLowerCase() : fromBase32(id)
        if (hash && hash !== next) return null
        hash = next
      } else if (key === 'dn' && !name) {
        // Plain text for textContent only. Drop direction overrides and controls.
        name = value.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' ').trim()
      }
    }
  } catch {
    return null // Invalid percent escapes or UTF-8.
  }
  // Never forward trackers, web seeds, display text or source URLs.
  return hash ? {hash, link: 'magnet:?xt=urn:btih:' + hash, name} : null
}
