import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import vm from 'node:vm'
const html=readFileSync(new URL('./cinema.html',import.meta.url),'utf8')
const source=html.split('<script>')[1].split('</script>')[0]
let now=0,id=0,images=0,requests=0
const jobs=new Map(),elements=new Map()
const document={title:'hide',body:{},documentElement:{},getElementById(key){
 if(!elements.has(key))elements.set(key,{style:{}})
 return elements.get(key)
}}
const box=vm.createContext({document,performance:{now:()=>now},Date:{now:()=>now},Image:class {constructor(){images++}},
 AbortController,fetch:()=>{requests++;return new Promise(()=>{})},
 setTimeout(fn,delay){jobs.set(++id,{at:now+delay,fn});return id},clearTimeout(i){jobs.delete(i)}})
function advance(n){
 const end=now+n
 for(;;){
  const [i,job]=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0]??[]
  if(!job||job.at>end)break
  jobs.delete(i);now=job.at;job.fn()
 }
 now=end
}
vm.runInContext(source,box)
const status=mode=>assert.equal(document.title,mode)
const item=(stat,hash='one')=>({stat,hash,data:JSON.stringify({movie:{title:'Title '+hash,backdrop_path:'/test.jpg'}}),preload_size:stat>=2?32*1048576:0,preloaded_bytes:stat===3?32*1048576:0})
box.poll();assert.equal(requests,1)
advance(1400);box.poll();assert.equal(requests,2)
box.observe([]);status('hide')
box.observe([item(0)]);status('armed');assert.equal(images,0);assert.ok(!document.body.className)
box.observe([item(1)]);status('armed')
advance(31000);box.observe([item(1)]);status('hide')
box.observe([]);box.observe([item(1)]);status('armed')
const picker={hash:'one',stat:3,stat_string:'Torrent working'}
advance(15000);box.observe([picker]);status('armed');assert.equal(images,0)
box.observe([item(2)]);status('show');assert.equal(document.documentElement.className,'cover')
assert.equal(document.body.className,'live');assert.equal(images,1)
advance(250);box.observe([item(2)]);assert.equal(images,1)
box.observe([item(3)]);advance(1499);status('show')
advance(1);status('fade');assert.equal(document.documentElement.className,'')
advance(841);status('hide')
box.observe([item(3)]);status('hide')
box.observe([picker]);status('hide')
box.observe([]);box.observe([picker]);status('armed')
box.observe([]);status('hide')
box.observe([item(2,'two')]);status('show')
box.observe([]);advance(20);status('fade')
box.observe([item(2,'three')]);status('show');advance(1000);status('show')
box.observe([item(2,'four')]);status('show2');assert.equal(document.getElementById('name').textContent,'Title four')
advance(20050);box.observe([item(2,'four')]);advance(900);status('hide')
box.observe([item(2,'four')]);status('hide')
box.observe([]);box.observe([item(2,'four')]);status('show')
console.log('OK: single flight, timeout, picker, immediate cover, ready, second start, cancel, switch, watchdog, replay')

// Regression 1.5.2. The chooser can stay in state 3 with no target for a long
// time. A new incomplete target is distinguishable from either a picker or
// a finished stream, even if the poller never sees a state 2.
function reset(){
 box.observe([]);advance(2600);box.observe([]);status('hide')
}
const partial=(done=0,hash='one')=>({...item(3,hash),preloaded_bytes:done})
reset()
const episode={...picker,file_stats:[{id:1,path:'1.mkv'},{id:2,path:'2.mkv'}]}
const before=images
box.observe([episode]);status('armed');advance(5500)
box.observe([episode]);status('armed');assert.equal(images,before)
box.observe([partial()]);status('buffer');assert.equal(images,before+1)
assert.equal(document.documentElement.className,'cover')
advance(350);box.observe([partial(1048576)],true);status('buffer')
assert.equal(document.getElementById('pct').textContent,'3%')
advance(200);box.observe([{...item(3),stat:'3'}]);advance(1499);status('buffer')
advance(1);status('fade');advance(900);status('hide')
box.observe([partial()]);status('hide') // Old measurements from an already played film.
reset()
box.observe([picker]);box.observe([{...partial(),preloaded_bytes:undefined}]);status('buffer')
advance(250);box.observe([{...item(2),stat:'2'}]);status('buffer') // same animation
box.observe([item(3)]);advance(2350);status('hide')
reset()
box.observe([picker]);box.observe([item(3)]);status('hide')
box.observe([picker]);status('hide')
box.observe([item(2)]);status('show') // explicitly replayed while still listed
box.observe([partial(1000)]);advance(900);status('hide') // observed preload ended
reset()
box.observe([partial(1)]);status('buffer')
advance(350);box.observe([partial(1)],false);status('buffer2')
advance(900);box.observe([partial(1)],false);status('buffer')
advance(1000);box.observe([partial(1)],false);status('buffer') // only two retries
advance(1800);box.observe([partial(1)]);advance(900);status('hide')
box.observe([partial(1)]);status('hide')
reset()
box.observe([{...item(2),stat:'2'}]);status('show')
advance(1);box.observe([item(2),item(2,'two')]);status('show2')
box.observe([item(2,'two'),item(2)]);status('show2')
box.observe([item(2)]);advance(900);status('hide') // previous film cannot resume the curtain
reset()
box.observe([partial()]);status('buffer')
for(let i=1;i<=21;i++){advance(1000);box.observe([partial(i)])}
advance(850);status('hide')
box.observe([partial(22)]);status('hide')
reset()
box.observe([null,{}, {hash:'test',stat:5,preload_size:1000}]);status('hide')
box.observe(null);status('hide')
box.observe([picker]);status('armed');box.observe(null);status('hide')
const oldFilm=vm.createContext({...box,document:{...document,title:'hide'}})
vm.runInContext(source,oldFilm)
oldFilm.observe([partial()]);assert.equal(oldFilm.document.title,'hide')
oldFilm.observe([partial(10)]);assert.equal(oldFilm.document.title,'hide')
console.log('OK: 1.5.2 / target edge, episodes, omitted bytes, transitions, retry limit, replay, stale data, simultaneous films, startup')

// The mock creates elements on demand. Check the real title and the absence
// of the old progress bar before exercising the script.
assert.match(html,/<h1 id="heading">\s*<span id="name"><\/span>\s*<\/h1>/)
assert.match(html,/#name\s*\{[^}]*background-clip:\s*text\b/)
assert.doesNotMatch(html,/<progress\b|(?:id|class)="(?:track|bar|fill)"|[.#](?:track|bar|fill)\b/i)
const nameEl=document.getElementById('name')
function checkFill(label,position){
 assert.equal(document.getElementById('pct').textContent,label)
 assert.equal(nameEl.style.backgroundPosition,position)
}
box.paintProgress(-1);checkFill('0%','100% 0')
box.paintProgress(101);checkFill('100%','0% 0')
box.paintProgress(null);checkFill('','100% 0')

reset()
const longTitle='A very long film title with literal <b>markup</b> & "quotes" in it'
const film={...item(2,'long'),preload_size:1000,data:JSON.stringify({movie:{title:longTitle}})}
box.observe([film]);checkFill('0%','100% 0')
assert.equal(nameEl.textContent,longTitle)
assert.equal(nameEl.innerHTML,undefined)
assert.equal(document.getElementById('heading').style.fontSize,'3.5vw')
box.observe([{...film,preloaded_bytes:479}]);checkFill('47%','53% 0')
assert.equal(nameEl.textContent,longTitle)
box.observe([{...film,preload_size:undefined}]);checkFill('','100% 0')
box.observe([{...film,stat:3,preloaded_bytes:1000}]);checkFill('100%','0% 0')
// A switch during the completion hold must clear the old film's fill.
box.observe([item(2,'next')]);checkFill('0%','100% 0')
assert.equal(nameEl.textContent,'Title next')
assert.equal(document.getElementById('heading').style.fontSize,'5.1vw')
box.observe([item(3,'next')]);checkFill('100%','0% 0')
advance(2340);status('hide');checkFill('','100% 0')
assert.equal(nameEl.textContent,'')
console.log('OK: 1.5.3 / title fill, long literal text, missing target, completion, switch, cleanup, no bottom bar')
reset()
box.observe([picker],false,true);status('hide')
box.observe([item(2)],false,true);status('hide')
box.observe([item(2)]);status('hide')
box.observe([item(3)]);status('hide')
box.observe([]);box.observe([item(2)]);status('show')
console.log('OK: 1.6 / no duplicate window for external playback, legacy HTTP launch still works')
