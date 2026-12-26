import {parseMagnet} from './magnet.mjs'
import {playableFiles} from './files.mjs'

// A real foreground activity owns this screen. The monitor for the older
// HTTP client must not add a second window on top of it.
export function externalPage(template){
 const head=template.split("// '3' by itself")[0]
 if(!head.includes('function render(')||head.includes('function observe('))throw Error('Missing cinema template')
 const css='<style>'+controls+'</style>'
 return head.replace('</head>',css+'</head>')
  .replace('<footer>','<section id="choices" hidden></section><footer>')
  .replace("connect-src http://127.0.0.1:8090;", "connect-src http://127.0.0.1:8090; media-src http://127.0.0.1:8090;")
  +'\n'+parseMagnet.toString()+'\n'+playableFiles.toString()+'\n'+externalClient.toString()+'\n'
  +'externalClient("EXTERNAL_BASE64")\n</script></body></html>'
}

function externalClient(payload){
 let input={}, movie={}, seq=0, stopped=false, sending=false, selected, activeIndex=0, nodes=[]
 try{
  input=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload),c=>c.charCodeAt(0))))
 }catch{}
 const clean=(v,n=240)=>typeof v==='string'?v.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,n):''
 const link=parseMagnet(input.link)
 const trustedHint=input.from==='prisma'
 const simple=input.cinema==='off'
 const choices=el('choices'), sleep=n=>new Promise(r=>setTimeout(r,n))
 const title=clean(input.title)||clean(input['android.intent.extra.TITLE'])||clean(input.name)||link?.name||''
 try{
  const data=JSON.parse(input.data)
  const m=data?.movie||data?.card||data||{}
  movie={title:clean(m.title||m.name),backdrop_path:clean(m.backdrop_path),img:clean(m.img),runtime:Number(m.runtime)||0,
   release_date:clean(m.release_date||m.first_air_date,10)}
 }catch{}
 if(!movie.title&&title)movie.title=title.split(/\s+\/\s+|\s+\(?\b(?:19|20)\d{2}\b/)[0].replace(/[._]/g,' ').trim().slice(0,160)
 if(!movie.backdrop_path)movie.backdrop_path=clean(input.backdrop)
 if(!movie.img)movie.img=clean(input.image)
 const poster=clean(input.poster,410)
 if(!trustedHint)movie={}
 if(simple){delete movie.img;delete movie.backdrop_path}
 const meta=JSON.stringify({movie})
 const valid=n=>!stopped&&seq===n
 const base={hash:link?.hash||'none',title:title||'AVStream',data:meta,poster,preload_size:0}
 function show(t={}){render({...t,hash:base.hash,data:meta,poster:base.poster,title:title||t.title||t.name||'AVStream'},null,'external')}
 function message(status,detail){put('status',status);put('amount',detail);paintProgress(null)}
 function restoreFocus(i){
  activeIndex=Math.min(nodes.length-1,Math.max(0,i))
  const b=nodes[activeIndex];if(!b)return
  b.focus({preventScroll:true});b.scrollIntoView({block:'nearest'})
 }
 function hideList(){choices.hidden=true;choices.replaceChildren();nodes=[];document.body.classList.remove('selecting')}
 function choose(entries,callback){
  hideList();choices.hidden=false;document.body.classList.add('selecting')
  nodes=entries.map((file,i)=>{
   const b=document.createElement('button')
   const title=document.createElement('span'),size=document.createElement('span')
   title.textContent=file.label
   size.textContent=file.ext?file.ext.toUpperCase()+'   ·   '+(file.length/1073741824).toFixed(2).replace('.',',')+' ГиБ':'›'
   b.append(title,size);b.onclick=()=>{if(nodes[i]===b){hideList();callback(file)}}
   b.onfocus=()=>{activeIndex=i};choices.appendChild(b);return b
  })
  restoreFocus(0)
 }
 document.addEventListener('keydown',e=>{
  if(choices.hidden||!nodes.length)return
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();restoreFocus(activeIndex+(e.key==='ArrowDown'?1:-1))}
  if((e.key==='Enter'||e.keyCode===23)&&!e.repeat){e.preventDefault();nodes[activeIndex]?.click()}
 })
 const failed=(status,detail,fn)=>{
  seq++;sending=false;hideList();message(status,detail);put('rate','—');put('eta','—')
  if(fn)choose([{label:'Повторить'}],fn)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stopped=true;seq++;for(const c of pending)c.abort()}})
 const pending=new Set()
 async function request(url,body,timeout=5000){
  const c=new AbortController();pending.add(c);const timer=setTimeout(()=>c.abort(),timeout)
  try{
   const opts={cache:'no-store',signal:c.signal,redirect:'error'}
   if(body){opts.method='POST';opts.headers={'Content-Type':'application/json'};opts.body=JSON.stringify(body)}
   const response=await fetch(url,opts)
   if(!response.ok)throw Error('server')
   return await response.json()
  }finally{clearTimeout(timer);pending.delete(c)}
 }
 async function state(){
  const t=await request('/torrents',{action:'get',hash:link.hash})
  if(t?.hash?.toLowerCase()!==link.hash)throw Error('wrong stream')
  return t
 }
 let opened=0,peerSeen=false
 function mark(stage,from,bytes=0){
  console.info('AVStart '+stage+' '+Math.round(performance.now()-from)+' '+bytes)
 }
 function peer(t){
  if(!peerSeen && Number(t?.active_peers)>0){peerSeen=true;mark('peer',opened)}
 }
 function play(){
  if(stopped||sending||document.hidden||!selected)return
  const path=selected+'&play'
  sending=true
  mark('handoff',opened)
  if(input.player==='Встроенный'){
   const v=document.createElement('video');v.src=path;v.controls=true;v.autoplay=true
   v.onerror=()=>{v.onerror=null;v.remove();failed('Не удалось открыть видео','Проверь выбор плеера в AVStream',play)}
   v.onended=()=>{v.remove();failed('Просмотр завершён','Нажми «Назад» для возврата в каталог',play)}
   document.body.appendChild(v);v.focus();v.play().catch(()=>{if(v.isConnected)v.onerror?.()});return
  }
  window.playerError=()=>failed('Плеер недоступен','Проверь плеер в настройках AVStream',play)
  location.assign(path)
  setTimeout(()=>{if(!stopped&&sending&&!document.hidden)window.playerError()},5000)
 }
 async function prepare(file){
  const n=++seq
  message('Готовим видео',file.label)
  selected='/stream/video.'+file.ext+'?link='+link.hash+'&index='+file.id
  let result,fail=false,complete=false
  const mode=['fast','stable'].includes(input.mode)?input.mode:'balanced'
  const run=Date.now()
  mark('select',opened,run)
  request(selected+'&preload&stat&startup='+mode+'&run='+run,null,125000).then(t=>{if(t?.hash?.toLowerCase()===link.hash){result=t;complete=true}else fail=true},()=>{fail=true})
  const begin=performance.now()
  while(valid(n)&&performance.now()-begin<125000){
   if(fail)break
   let t
   try{t=complete&&result?result:await state()}catch{}
   if(!valid(n))return
   if(t?.hash?.toLowerCase()===link.hash){
    peer(t)
    const current=t.startup?.id===run && t.startup.mode===mode
    const early=current && mode!=='stable' && t.startup.early>0 && t.startup.head>=t.startup.early
    const target=current?Math.min(file.length,Number(early?t.startup.early:t.preload_size)||0):0
    const bytes=current?Math.max(0,Number(t.startup.head)||0):0
    show({...t,preloaded_bytes:Math.min(bytes,target),preload_size:target})
    if(current && target>0 && ((early && [2,3].includes(Number(t.stat))) || (t.startup.done && Number(t.stat)===3))){
     paintProgress(100);put('status','Буфер заполнен');put('eta','Готово')
     mark('buffer',begin,target)
     if(valid(n))play()
     return
    }
    if(t===result)break
   }
   await sleep(160)
  }
  if(valid(n))failed('Не удалось заполнить буфер','Проверь доступность раздачи',beginLoad)
 }
 async function beginLoad(){
  const n=++seq;const started=performance.now()
  opened=started;peerSeen=false
  mark('begin',opened)
  message('Подключаемся к пирам','Получаем список файлов')
  let t
  for(let retry=0;retry<7&&valid(n);retry++){
   try{
    t=await request('/torrents',{action:'add',link:link.link,save_to_db:false},40000)
    if(t?.hash?.toLowerCase()===link.hash)break
   }catch{}
   if(performance.now()-started>6000)break
   await sleep(450)
  }
  if(!valid(n))return
  if(t?.hash?.toLowerCase()!==link.hash){failed('Раздача недоступна','Проверь, запущен ли сервер AVStream',beginLoad);return}
  while(valid(n)&&performance.now()-started<65000){
   peer(t)
   if(t?.file_stats?.length){
    mark('metadata',opened)
    const files=playableFiles(t.file_stats)
    if(!files.length){failed('Нет видеофайлов','Нажми «Назад» для выбора другой раздачи');return}
    if(!movie.title){
     const label=clean(t.title||t.name||files[0].label).replace(/[._]/g,' ').split(/\s+(?:\(?\d{4}\b|2160p|1080p|BluRay|WEB-DL)/i)[0]
     put('name',label||'AVStream');el('heading').style.fontSize=label.length>40?'3.5vw':'5.1vw'
    }
    if(files.length===1){prepare(files[0]);return}
    message('Выбор файла','Выбери серию и нажми OK');choose(files,prepare);return
   }
   show(t);message('Подключаемся к пирам','Получаем список файлов')
   await sleep(460)
   if(!valid(n))return
   try{t=await state()}catch{}
  }
  if(valid(n))failed('Нет ответа от пиров','Попробуй другую раздачу или повтори попытку',beginLoad)
 }
 if(!trustedHint||simple)base.poster=''
 show(base)
 if(simple)document.documentElement.classList.add('compact')
 if(!link){failed('Ссылка не поддерживается','Нужна magnet-ссылка с идентификатором BTIH. Нажми «Назад»');return}
 if(trustedHint)beginLoad()
 else {message('Открыть в AVStream?','Нажми «Назад» для отмены');choose([{label:'Открыть раздачу'}],beginLoad)}
}

const controls=`
#choices{position:fixed;left:6.3vw;right:6.3vw;top:44vh;max-height:47vh;overflow-y:auto;scrollbar-width:none}
#choices::-webkit-scrollbar{display:none}
#choices button{display:flex;width:100%;align-items:center;gap:2vw;justify-content:space-between;min-height:8.7vh;margin:.9vh 0;padding:1.55vh 2vw;border-radius:1vw;background:#162030ee;color:#f5f7fb;font:500 1.65vw Roboto,sans-serif;text-align:left;border:.16vw solid #aec1e11c;outline:none}
#choices button:focus{color:#211708;background:linear-gradient(100deg,#ffbf5d,#ffda91);border-color:#ffdc94}
#choices button span:first-child{overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#choices button span:last-child{white-space:nowrap;font-size:1.4vw}
.selecting footer,.selecting #info,.compact footer,.compact #photo,.compact #info{display:none}
.selecting main{bottom:59vh;left:6.3vw;right:6.3vw;animation:none}
.selecting h1{font-size:3.3vw!important;-webkit-line-clamp:2;max-width:85vw;margin:0}
.selecting .progress{margin-top:1.4vh}
.compact body{background:#090e1b;animation:none}
.compact h1{font-size:2.6vw!important}
video{position:fixed;inset:0;width:100%;height:100%;background:#000;z-index:10}
`
