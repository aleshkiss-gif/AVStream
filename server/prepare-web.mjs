// SPDX-License-Identifier: GPL-3.0-only
// Prepare TorrServer MatriX.152's web UI for AVStream without writing the
// upstream service credential or the upstream LAN endpoint to the worktree.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sourceURL = 'https://raw.githubusercontent.com/YouROK/TorrServer/MatriX.152/server/web/pages/template/pages/static/js/main.771d90de.js'
const originalHash = '0f6325af9afc73e25e0e09ec3295e843421280504c68e0bf9c2a5420ae87c8fb'
const cleanedHash = '6417794c5b698d5b0a7d0285705c9102ae7753351dcfd2e14b54572602d765a2'
const output = fileURLToPath(new URL('./web/pages/template/pages/static/js/main.407fc27b.js', import.meta.url))
const sha = data => createHash('sha256').update(data).digest('hex')

async function getBundle() {
  if (process.argv[2]) return readFileSync(process.argv[2])
  const response = await fetch(sourceURL, { signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw new Error('Upstream web bundle returned HTTP ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}

if (existsSync(output)) {
  if (sha(readFileSync(output)) !== cleanedHash) {
    throw new Error('Existing web bundle differs from the expected AVStream version. Move it aside and retry.')
  }
} else {
  const bytes = await getBundle()
  if (sha(bytes) !== originalHash) throw new Error('Unexpected upstream MatriX.152 web bundle checksum')
  const input = bytes.toString('utf8')
  const key = input.match(/REACT_APP_TMDB_API_KEY:("[a-f0-9]{32}")/)?.[1]
  const host = input.match(/REACT_APP_SERVER_HOST:("http:\/\/192\.168\.\d+\.\d+:8090")/)?.[1]
  if (!key || !host) throw new Error('Unexpected upstream web bundle structure')
  // Keep the original column offsets for the source map. The filename changes
  // because the Go server sends immutable cache headers for static assets.
  const normalized = input.replaceAll(key, '""'.padEnd(key.length))
    .replaceAll(host, 'window.location.origin'.padEnd(host.length))
  const cleaned = normalized.replaceAll('771d90de', sha(normalized).slice(0, 8))
  if (cleaned.includes(key) || cleaned.includes(host) || sha(cleaned) !== cleanedHash) {
    throw new Error('Unexpected AVStream web bundle checksum')
  }
  writeFileSync(output, cleaned, { flag: 'wx' })
}
console.log('Verified AVStream web UI ' + cleanedHash)
