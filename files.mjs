// Embedded by source in the WebView. Paths are metadata only. Use id and ext
// for the stream request, and render labels with textContent.
export function playableFiles(stats) {
  if (!Array.isArray(stats)) return []
  const files = [], ids = new Set()
  const video = /\.(mp4|mkv|avi|m4v|mov|ts|mpeg|webm|m2ts|mpg|wmv|mts|vob|flv|3gp|ogm|ogv|divx)$/i
  for (const entry of stats) {
    if (!entry || typeof entry.path !== 'string') continue
    const {id, path, length} = entry
    if (!Number.isSafeInteger(id) || id <= 0 ||
        !Number.isSafeInteger(length) || length <= 0) continue
    const name = path.split(/[\\/]/).pop()
    const match = video.exec(name)
    if (!match || !match.index || name.startsWith('._')) continue
    // Two different video choices cannot be addressed by the same index.
    if (ids.has(id)) return []
    ids.add(id)
    const label = clean(name.slice(0, match.index))
    files.push({id, path, length, ext: match[1].toLowerCase(), label: label || 'Видео ' + id})
  }

  function clean(text) {
    return text.replace(/[._\s<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim()
  }
  // Keep short episodes. Only hide explicitly marked clips when there is
  // an unmarked video at least five times as long in bytes.
  const clip = /(?:^|[\s._()[\]\\/~-])(?:samples?|trailers?|teasers?|с[еэ]мпл[ы]?|трейлер[ы]?|тизер[ы]?)(?=$|[\s._()[\]\\/~-])/i
  let main = 0
  for (const f of files) if (!clip.test(f.path)) main = Math.max(main, f.length)
  const choices = files.filter(f => f.length > main / 5 || !clip.test(f.path))

  // A season folder can be the only way to distinguish two "01.mkv" files.
  const counts = new Map()
  for (const f of choices) counts.set(f.label, (counts.get(f.label) || 0) + 1)
  for (const f of choices) {
    if (counts.get(f.label) > 1) {
      const dirs = f.path.split(/[\\/]/).slice(0, -1).map(clean).filter(Boolean)
      f.label = [...dirs, f.label + '.' + f.ext].join(' / ')
    }
  }
  const order = new Intl.Collator('ru', {numeric: true, sensitivity: 'base'})
  return choices.sort((a, b) => order.compare(a.path.replace(/\\/g, '/'), b.path.replace(/\\/g, '/')) || a.id - b.id)
}
