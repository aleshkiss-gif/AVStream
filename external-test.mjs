import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import {externalPage} from './external.mjs'

const template=fs.readFileSync(new URL('./cinema.html',import.meta.url),'utf8')
const page=externalPage(template)
assert.equal(page.split('EXTERNAL_BASE64').length,2)
assert.ok(!page.includes('18090')&&!page.includes('function poll('))
const src=page.split('<script>')[1].split('</script>')[0]
const hash='1234'.repeat(10),link='magnet:?xt=urn:btih:'+hash
const one={id:7,length:5e9,path:'movie.File.mkv'}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
function setup(overrides={},files=[one],mode='ready'){
 const el=new Map(),events={},calls=[],launched=[],images=[]
 function node(){return {textContent:'',style:{},classList:{add(){},remove(){}},children:[],
  append(...a){this.children.push(...a)},appendChild(n){this.children.push(n)},
  replaceChildren(){this.children=[]},focus(){this.onfocus?.()},scrollIntoView(){},
  play(){return Promise.resolve()},click(){this.onclick()}}}
 const doc={hidden:false,body:node(),documentElement:node(),getElementById(id){if(!el.has(id))el.set(id,node());return el.get(id)},
  createElement:node,addEventListener:(k,fn)=>events[k]=fn}
 const info={hash,stat:3,name:'Movie',file_stats:files}
 let release
 const gate=new Promise(r=>release=r)
 const env={document:doc,performance,TextDecoder,atob,Image:class {constructor(){images.push(1)}},AbortController,
  setTimeout:(f,n)=>n<2000?setTimeout(f,2):0,clearTimeout,location:{assign:path=>launched.push(path)},
  async fetch(url,opt){
   const req=opt.body&&JSON.parse(opt.body);calls.push({url,req})
   assert.equal(opt.redirect,'error')
   if(url==='/torrents'){
    if(req.action==='add')return {ok:true,json:async()=>info}
    assert.equal(req.action,'get')
    return {ok:true,json:async()=>({...info,stat:2,preload_size:100,preloaded_bytes:66})}
   }
   if(mode==='blocked')await gate
   if(mode==='failed')return {ok:false}
   return {ok:true,json:async()=>({...info,preload_size:100,preloaded_bytes:105})}
  }}
 env.window=env
 const payload={link:link+'&tr=https://invalid.invalid/',title:'Название',cinema:'on',from:'prisma',...overrides}
 vm.runInNewContext(src.replace('EXTERNAL_BASE64',Buffer.from(JSON.stringify(payload)).toString('base64')),env)
 return {events,doc,calls,launched,release,images,get:id=>doc.getElementById(id)}
}
{
 const a=setup({title:'Фильм <b>текст</b>'})
 await pause(35)
 assert.equal(a.get('name').textContent,'Фильм <b>текст</b>')
 assert.equal(a.calls[0].req.save_to_db,false)
 assert.equal(a.calls[0].req.link,link)
 assert.equal(a.calls[1].url,'/stream/video.mkv?link='+hash+'&index=7&preload&stat')
 assert.deepEqual(a.launched,['/stream/video.mkv?link='+hash+'&index=7&play'])
 assert.equal(a.get('pct').textContent,'100%')
}
{
 const a=setup({},[one,{...one,path:'2.mp4',id:4}])
 await pause(10);assert.equal(a.calls.length,1);assert.equal(a.get('choices').children.length,2)
 a.events.keydown({key:'ArrowDown',preventDefault(){}})
 a.events.keydown({key:'Enter',preventDefault(){}})
 await pause(30);assert.equal(a.launched.length,1);assert.ok(a.launched[0].endsWith('index=7&play'))
}
{
 const a=setup({from:'other'})
 assert.equal(a.calls.length,0);a.get('choices').children[0].click();await pause(24);assert.equal(a.launched.length,1)
 const b=setup({link:'http://localhost/bad'});assert.equal(b.calls.length,0)
 const c=setup({},[one],'blocked')
 await pause(15);assert.equal(c.launched.length,0);assert.equal(c.get('pct').textContent,'66%')
 c.doc.hidden=true;c.events.visibilitychange();c.release();await pause(22);assert.equal(c.launched.length,0)
 const d=setup({},[one],'failed');await pause(20);assert.equal(d.launched.length,0);assert.equal(d.get('choices').children.length,1)
 const e=setup({player:'Встроенный'});await pause(26);assert.equal(e.launched.length,0);assert.ok(e.doc.body.children[0].src.endsWith('&play'))
}
console.log('OK: foreground intent, payload, metadata and title, no history, preload before play, D-pad, cancellation, fallback, built-in player')
