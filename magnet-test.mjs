import assert from 'node:assert/strict'
import vm from 'node:vm'
import {parseMagnet} from './magnet.mjs'

const hash = '0123456789abcdef0123456789abcdef01234567'
const base32 = 'AERUKZ4JVPG66AJDIVTYTK6N54ASGRLH'
const prefix = 'magnet:?xt=urn:btih:'
const link = prefix + hash
const v2 = 'xt=urn:btmh:1220' + 'ab'.repeat(32)
const expected = {hash, link, name: ''}
const title = 'Фильм + тест & серия #2'
const trackers = '&tr=udp://tracker.invalid:80/announce&tr=https%3A%2F%2Fexample.invalid%2Fa%3Fb%3Dc'

assert.deepEqual(parseMagnet(link), expected)
assert.deepEqual(parseMagnet(link.toUpperCase()), expected)
assert.deepEqual(parseMagnet(prefix + base32.toLowerCase()), expected)
assert.deepEqual(parseMagnet(prefix + 'A'.repeat(32)).hash, '0'.repeat(40))
assert.deepEqual(parseMagnet(prefix + '7'.repeat(32)).hash, 'f'.repeat(40))
assert.deepEqual(parseMagnet(link + '&XT=URN:BTIH:' + base32), expected)
assert.deepEqual(parseMagnet('magnet:?' + v2 + '&xt=urn:btih:' + hash), expected)
assert.deepEqual(parseMagnet(link + '&' + v2.toUpperCase()), expected)
assert.deepEqual(parseMagnet(link + trackers + '&as=file:///foo&xs=http://example.invalid&ws=https://example.invalid'), expected)
assert.deepEqual(parseMagnet('magnet:?dn=' + encodeURIComponent(title).replace(/%20/g, '+') +
  trackers + '&%78%74=urn%3Abtih%3a' + hash), {...expected, name: title})
assert.deepEqual(parseMagnet(link + '&dn=A%26xt%3Dfake%252B%23%2B+test'), {...expected, name: 'A&xt=fake%2B#+ test'})
assert.deepEqual(parseMagnet(link + '&dn=%00A%0AB%E2%80%AE&dn=second'), {...expected, name: 'A B'})
const limit = (link + '&tr=').padEnd(65536, 'a')
assert.deepEqual(parseMagnet(limit), expected)

for (const invalid of [
  null, undefined, {}, [link], 7, '', hash, 'magnet:?', 'magnet:?dn=test', 'magnet:?' + v2,
  'https://example.invalid/?' + link, 'magnet://?xt=urn:btih:' + hash, 'magnet:?other=xt=urn:btih:' + hash,
  'magnet:?xt=urn%253Abtih%253A' + hash, prefix + hash.slice(1), link + 'a', link + '%20',
  prefix + hash.slice(1) + 'g', prefix + '1'.repeat(32), prefix + base32 + '=', prefix + base32.slice(1),
  link + '#fragment', link + '\n', link + '%0A', link + '&xt', link + '&xt=', link + '&xt=urn:btih:bad',
  link + '&%58T=urn:btih:' + 'f'.repeat(40), link + '&xt.1=urn:btih:' + hash,
  link + '&' + v2 + '&' + v2.slice(0, -1) + 'a', link + '&' + v2.slice(0, -1),
  link + '&%xx=val', link + '&dn=%', link + '&dn=%C0%80', link + '&dn=\ud800', limit + 'a'
]) assert.equal(parseMagnet(invalid), null)

// Verify the exact standalone source can run in a WebView-like global scope.
const embedded = vm.runInNewContext('(' + parseMagnet.toString() + ')')
assert.deepEqual({...embedded(prefix + base32 + trackers + '&dn=' + encodeURIComponent(title))}, {...expected, name: title})
assert.equal(embedded(link + '&xt=urn:btih:' + '0'.repeat(40)), null)
console.log('OK: magnet hex, base32, hybrid, UTF-8, strict identifiers, stripped URLs, length limit and isolated WebView source')
