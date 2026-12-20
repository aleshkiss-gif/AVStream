import assert from 'node:assert/strict'
import vm from 'node:vm'
import {playableFiles} from './files.mjs'

const file = (id, path, length = 1000000000) => ({id, path, length})
const ids = stats => playableFiles(stats).map(f => f.id)
for (const missing of [undefined, null, '', {}, [], [null, 1, {}, {path: []}]]) {
  assert.deepEqual(playableFiles(missing), [])
}
for (const bad of [0, -1, 0.1, '1', null, undefined, true, NaN, Infinity, 2 ** 53]) {
  assert.deepEqual(playableFiles([{...file(1, '01.mkv'), id: bad}]), [])
  assert.deepEqual(playableFiles([{...file(1, '01.mkv'), length: bad}]), [])
}
assert.deepEqual(ids([file(1, 'A.mkv'), file(1, 'B.mkv')]), [])
const film = file(7, 'Каталог/Город_у.моря.1080p.MKV', 8 * 1024 ** 3)
assert.deepEqual(playableFiles([
  ...['poster.jpg', 'film.srt', 'movie.mkv.exe', 'audio.mp3', 'audio.mka', '._film.mp4',
    'playlist.m3u8', '.mp4', 'movie.mp4?index=33', 'a.mkv#frag', 'film.mkv/'].map((name, i) => file(i + 10, name)),
  film
]), [{...film, ext: 'mkv', label: 'Город у моря 1080p'}])

const episodes = Object.freeze([
  file(3, 'Сезон 10/Серия 1.mp4'),
  file(8, 'Сезон 2/Серия 10.ts', 2000000000),
  file(4, 'Сезон 2\\Серия 2.avi', 30000000),
  file(9, 'Сезон 2/Серия 1.m2ts')
].map(Object.freeze))
assert.deepEqual(ids(episodes), [9, 4, 8, 3])
assert.deepEqual(playableFiles(episodes).map(f => f.label), [
  'Сезон 2 / Серия 1.m2ts', 'Серия 2', 'Серия 10', 'Сезон 10 / Серия 1.mp4'
])
assert.deepEqual(ids([file(3, 'Я.mkv'), file(2, 'А.mkv'), file(1, 'Б.mkv')]), [2, 1, 3])

const clips = [file(1, 'Samples/clip.webm', 5000000), file(2, 'ТРЕЙЛЕР.mov', 20000000),
  file(5, 'Город.sample.mkv', 30000000), file(6, 'Сэмпл.mp4', 10000000)]
assert.deepEqual(ids([film, ...clips]), [7])
assert.equal(playableFiles(clips).length, clips.length)
assert.deepEqual(ids([clips[0]]), [1])
assert.equal(playableFiles([film, file(2, 'Trailer Park Boys.avi', film.length)]).length, 2)
assert.equal(playableFiles([film, file(2, 'Resampled.mp4', 12345)]).length, 2)
const unsafe = file(5, 'a?index=2/<b>Кино\u202e\n#3.Mp4')
assert.deepEqual(playableFiles([unsafe]), [{...unsafe, ext: 'mp4', label: 'b Кино #3'}])

// Execute exactly what is injected, without module bindings or a DOM.
const embedded = vm.runInNewContext('(' + playableFiles.toString() + ')')
assert.deepEqual(Array.from(embedded([...episodes, ...clips]), f => ({...f})), playableFiles(episodes))
console.log('OK: video metadata, natural episode order, sample filtering, TV labels and isolated WebView source')
