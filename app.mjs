// AVStream. Generate DEX directly from symbolic instructions, no SDK required.
import {build} from './dex.mjs'
import {externalPage} from './external.mjs'
import fs from 'node:fs'
import path from 'node:path'
const pkg='Lru/aleshkiss/avstream/', A=pkg+'MainActivity;', S=pkg+'StreamService;', Act='Landroid/app/Activity;', Svc='Landroid/app/Service;', Ctx='Landroid/content/Context;', Intent='Landroid/content/Intent;', File='Ljava/io/File;', Str='Ljava/lang/String;', Seq='Ljava/lang/CharSequence;', V='V', I='I', Z='Z', O='Ljava/lang/Object;', Proc='Ljava/lang/Process;', Arr='['+Str, TV='Landroid/widget/TextView;', Btn='Landroid/widget/Button;', View='Landroid/view/View;', LL='Landroid/widget/LinearLayout;', Click='Landroid/view/View$OnClickListener;', N='Landroid/app/Notification;', NB='Landroid/app/Notification$Builder;', NC='Landroid/app/NotificationChannel;', NM='Landroid/app/NotificationManager;', PB='Ljava/lang/ProcessBuilder;', FO='Ljava/io/FileOutputStream;', Ex='Ljava/lang/Exception;', Log='Landroid/util/Log;'
function method(name,ret,args,fn,access=1){
 const ins=args.length+((access&8)?0:1)
 return {name,ret,args,access,ins,regs:16,outs:6,code:ref=>{
 const words=[], labels={}, fix=[],catches=[]
 const w=(...a)=>words.push(...a.map(x=>x&65535))
 function invoke(op,owner,name,ret,args,regs,dest){
  const [a=0,b=0,c=0,d=0,e=0]=regs
  if(regs.length>5||regs.length!==args.reduce((n,t)=>n+(t==='J'||t==='D'?2:1),0)+(op===0x71?0:1)||regs.some(i=>i>15))throw Error(name)
  w(op|(regs.length<<12)|(e<<8),ref.method(owner,name,ret,args),a|b<<4|c<<8|d<<12)
  if(dest!==undefined)w((ret==='I'||ret==='Z'?0x0a:0x0c)|(dest<<8))
 }
 const p=16-ins
 fn({p,w,ref,call:(...a)=>invoke(0x6e,...a),supercall:(...a)=>invoke(0x6f,...a),stat:(...a)=>invoke(0x71,...a),
 init:(type,args,regs)=>invoke(0x70,type,'<init>',V,args,regs),newObj:(r,t)=>w(0x22|r<<8,ref.type(t)),
 text:(r,s)=>w(0x1a|r<<8,ref.str(s)),num:(r,i)=>w(0x14|r<<8,i,i>>>16),
 cls:(r,t)=>w(0x1c|r<<8,ref.type(t)),cast:(r,t)=>w(0x1f|r<<8,ref.type(t)),
 get:(r,owner,key,t)=>w(0x62|r<<8,ref.field(owner,key,t)),put:(r,owner,key,t)=>w(0x69|r<<8,ref.field(owner,key,t)),
 field:(r,base,owner,key,t)=>w(0x54|r<<8|base<<12,ref.field(owner,key,t)),
 array:(r,len,t)=>w(0x23|r<<8|len<<12,ref.type(t)),elt:(src,r,idx)=>w(0x4d|src<<8,r|idx<<8),
 label:n=>labels[n]=words.length,branch:(op,n)=>{fix.push([words.length,n]);w(op,0)},
 trap:(start,end,handler)=>catches.push({start,end,handler,type:Ex}),ret:()=>w(0x0e)})
 for(const [i,n] of fix){if(labels[n]==null)throw Error(n);words[i+1]=(labels[n]-i)&65535}
 return {words,tries:catches.map(c=>({...c,start:labels[c.start],end:labels[c.end],handler:labels[c.handler]}))}
 }}
}
const ctor=base=>method('<init>',V,[],({p,init,ret})=>{init(base,[],[p]);ret()},0x10001)
const settings=JSON.stringify({BitTorr:{StoreSettingsInJson:true,StoreViewedInJson:false,EnableBonjour:false,EnableDLNA:false,DisableUPNP:true,EnableLPD:false,EnableIPv6:false,DisableTCP:false,DisableUTP:false,CacheSize:335544320,PreloadCache:10,ConnectionsLimit:25,RetrackersMode:1,TorrentDisconnectTimeout:30,ReaderReadAHead:95,ResponsiveMode:true,ShowFSActiveTorr:true}})
const service={type:S,super:Svc,access:1,interfaces:[],fields:[{name:'server',type:Proc,access:9}],methods:[ctor(Svc),
 method('onBind','Landroid/os/IBinder;',[Intent],({num,w})=>{num(0,0);w(0x11)}),
 method('onCreate',V,[],({p,supercall,call,newObj,init,cast,num,text,field,get,put,array,elt,branch,label,trap,w,stat,ret})=>{
 supercall(Svc,'onCreate',V,[],[p])
 label('begin')
 text(0,'udp.check');text(1,'');stat(A,'write',Z,[Ctx,Str,Str],[p,0,1])
 text(0,'stream');text(1,'AVStream');num(2,2)
 newObj(3,NC);init(NC,[Str,Seq,I],[3,0,1,2])
 text(4,'notification');call(Ctx,'getSystemService',O,[Str],[p,4],5);cast(5,NM)
 call(NM,'createNotificationChannel',V,[NC],[5,3])
 newObj(6,NB);init(NB,[Ctx,Str],[6,p,0])
 num(7,0x7f010002);call(NB,'setSmallIcon',NB,[I],[6,7])
 call(NB,'setContentTitle',NB,[Seq],[6,1])
 text(7,'Локальный сервер · 127.0.0.1:8090');call(NB,'setContentText',NB,[Seq],[6,7])
 call(NB,'build',N,[],[6],7);num(8,41);call(Svc,'startForeground',V,[I,N],[p,8,7])
 call(Ctx,'getFilesDir',File,[],[p],5);text(4,'session-v12');newObj(1,File);init(File,[File,Str],[1,5,4]);call(File,'mkdirs',Z,[],[1]);call(File,'getAbsolutePath',Str,[],[1],2)
 text(3,'settings.json');newObj(4,File);init(File,[File,Str],[4,1,3]);call(File,'exists',Z,[],[4],5)
 branch(0x39|5<<8,'config')
 newObj(6,FO);init(FO,[File],[6,4]);text(7,settings);call(Str,'getBytes','[B',[],[7],8)
 call(FO,'write',V,['[B'],[6,8]);call(FO,'close',V,[],[6])
 label('config')
 const AI='Landroid/content/pm/ApplicationInfo;'
 call(Ctx,'getApplicationInfo',AI,[],[p],3);field(4,3,AI,'nativeLibraryDir',Str)
 text(5,'/libtorrserver.so');call(Str,'concat',Str,[Str],[4,5],6)
 const cmd=[6,'-r','-i','127.0.0.1','-p','8090','--path',2,'--logpath','/dev/null']
 num(7,cmd.length);array(8,7,Arr)
 cmd.forEach((v,i)=>{num(9,i);if(typeof v==='string')text(10,v);elt(typeof v==='string'?10:v,8,9)})
 newObj(11,PB);init(PB,[Arr],[11,8]);call(PB,'directory',PB,[File],[11,1])
 num(9,1);call(PB,'redirectErrorStream',PB,[Z],[11,9])
 newObj(10,File);text(9,'/dev/null');init(File,[Str],[10,9]);call(PB,'redirectOutput',PB,[File],[11,10])
 call(PB,'start',Proc,[],[11],12);put(12,S,'server',Proc)
 label('end');ret()
 label('failure');w(0x000d);text(1,'AVStream');text(2,'Server start failed')
 stat(Log,'e',I,[Str,Str,'Ljava/lang/Throwable;'],[1,2,0]);call(Svc,'stopSelf',V,[],[p]);ret()
 trap('begin','end','failure')
 }),
 method('onStartCommand',I,[Intent,I,I],({p,num,w,stat})=>{stat(Cinema,'watch',V,[Ctx],[p]);stat(pkg+'UpdateHub;','background',V,[Ctx],[p]);num(0,2);w(0xf)}),
 method('onDestroy',V,[],({p,call,get,put,branch,num,label,supercall,ret,text,stat})=>{
 stat(Cinema,'clear',V,[],[]);get(0,S,'server',Proc);branch(0x38,'done');call(Proc,'destroy',V,[],[0]);num(0,0);put(0,S,'server',Proc)
 label('done');text(0,'udp.check');text(1,'');stat(A,'write',Z,[Ctx,Str,Str],[p,0,1]);supercall(Svc,'onDestroy',V,[],[p]);ret()
 })
]}
const Run='Ljava/lang/Runnable;', WV='Landroid/webkit/WebView;', WS='Landroid/webkit/WebSettings;', TF='Landroid/graphics/Typeface;', VG='Landroid/view/ViewGroup;', GD='Landroid/graphics/drawable/GradientDrawable;', Draw='Landroid/graphics/drawable/Drawable;'
const f32=x=>{let b=Buffer.alloc(4);b.writeFloatLE(x);return b.readUInt32LE()}
function serviceIntent({p,newObj,init,cls}){
 cls(1,S);newObj(0,Intent);init(Intent,[Ctx,'Ljava/lang/Class;'],[0,p,1])
}
function start(api){serviceIntent(api);api.call(Ctx,'startForegroundService','Landroid/content/ComponentName;',[Intent],[api.p,0])}
const activity={type:A,super:Act,access:1,interfaces:[Click,Run],fields:[],methods:[ctor(Act),
 method('onDestroy',V,[],({p,num,call,branch,label,cast,supercall,ret})=>{
 num(0,901);call(Act,'findViewById',View,[I],[p,0],1);branch(0x38|1<<8,'finished')
 cast(1,WV);call(WV,'stopLoading',V,[],[1])
 call(View,'getParent','Landroid/view/ViewParent;',[],[1],2);branch(0x38|2<<8,'release');cast(2,VG)
 call(VG,'removeView',V,[View],[2,1]);label('release');call(WV,'destroy',V,[],[1])
 label('finished');supercall(Act,'onDestroy',V,[],[p]);ret()
 }),
 method('onBackPressed',V,[],({p,num,call,branch,label,supercall,ret,stat})=>{
 num(0,1);call(Act,'findViewById',View,[I],[p,0],1);branch(0x39|1<<8,'leave');call(Act,'recreate',V,[],[p]);ret()
 label('leave');supercall(Act,'onBackPressed',V,[],[p]);ret()
 }),
 method('onCreate',V,['Landroid/os/Bundle;'],api=>{
 const {p,supercall,call,newObj,init,num,text,get,w,stat}=api
 supercall(Act,'onCreate',V,['Landroid/os/Bundle;'],[p,15])
 start(api)
 const root=2
 newObj(root,LL);init(LL,[Ctx],[root,p])
 num(3,1);call(LL,'setOrientation',V,[I],[root,3])
 num(3,17);call(LL,'setGravity',V,[I],[root,3])
 num(3,0x7f010003);call(View,'setBackgroundResource',V,[I],[root,3])
 const R='Landroid/content/res/Resources;',DM='Landroid/util/DisplayMetrics;'
 call(Ctx,'getResources',R,[],[p],8);call(R,'getDisplayMetrics',DM,[],[8],9)
 w(0x52|10<<8|9<<12,api.ref.field(DM,'heightPixels',I))
 num(11,f32(1080));w(0x82|10<<8|10<<12);w(0xc9|10<<8|11<<12)
 function scaled(r,v,integer=true){
   num(r,f32(v));w(0xc8|r<<8|10<<12)
   if(integer)w(0x87|r<<8|r<<12)
 }
 let parent=12
 function box(r,id,vertical=true){
  newObj(r,LL);init(LL,[Ctx],[r,p]);num(4,vertical?1:0);call(LL,'setOrientation',V,[I],[r,4]);num(4,17);call(LL,'setGravity',V,[I],[r,4])
  num(4,id);call(View,'setId',V,[I],[r,4]);num(4,-1);num(5,vertical?-1:-2);call(VG,'addView',V,[View,I,I],[vertical?2:12,r,4,5])
 }
 function row(msg,size,color,bold,id=0,h=0,width=0){
  newObj(3,TV);init(TV,[Ctx],[3,p])
  text(4,msg);if(msg.includes("<font"))stat("Landroid/text/Html;","fromHtml","Landroid/text/Spanned;",[Str],[4],4);call(TV,'setText',V,[Seq],[3,4])
  num(4,color);call(TV,'setTextColor',V,[I],[3,4])
  num(4,0);scaled(5,size,false);call(TV,'setTextSize',V,[I,'F'],[3,4,5])
  num(4,17);call(TV,'setGravity',V,[I],[3,4])
  if(bold){get(4,TF,'DEFAULT_BOLD',TF);call(TV,'setTypeface',V,[TF],[3,4])}
  if(id){num(4,id);call(View,'setId',V,[I],[3,4])}
  if((id>=2 && id<=5)||id===8||id===9||id===10||id===11){
   num(4,1);call(View,'setFocusable',V,[Z],[3,4])
   call(View,'setOnClickListener',V,[Click],[3,p])
   call(View,'setOnFocusChangeListener',V,['Landroid/view/View$OnFocusChangeListener;'],[3,p])
   num(4,0);api.stat(A,'paint',V,[View,Z],[3,4])
  }
  scaled(4,width||(id===2||id===10?930:1730));scaled(5,h)
  call(VG,'addView',V,[View,I,I],[parent,3,4,5])
 }
 box(12,50)
 row('AV<font color="#FFC466">Stream</font>',130,0xfff8f6ee,true,0,158)
 row('Запуск…',31,0xff8adbc4,false,1,62)
 row('',5,0,false,0,68)
 box(11,52,false);parent=11
 row('▶   Смотреть',38,0xffffffff,true,2,112,388)
 row('',5,0,false,0,12,30)
 row('⚙︎   Настройки',38,0xffffffff,true,10,112,388)
 parent=12;row('',26,0xffffc466,false,12,52)
 call(Act,'setContentView',V,[View],[p,root]);num(4,2);call(Act,'findViewById',View,[I],[p,4],5);call(View,'requestFocus',Z,[],[5]);call(A,'run',V,[],[p]);api.ret()
 }),
 method('onResume',V,[],({p,supercall,stat,ret})=>{
 supercall(Act,'onResume',V,[],[p]);stat(pkg+'UpdateHub;','home',V,[Act],[p]);ret()
 }),
 method('paint',V,[View,Z],({p,call,newObj,init,num,cast,branch,label,ret})=>{
 cast(p,TV);newObj(0,GD);init(GD,[],[0]);num(1,f32(48));call(GD,'setCornerRadius',V,['F'],[0,1])
 branch(0x38|15<<8,'normal');num(1,0xffffc466);num(2,0xff131621);num(4,0xffffdc9c);branch(0x29,'apply')
 label('normal');num(1,0xff1c2537);num(2,0xfff0f3ff);num(4,0xff3b485f)
 label('apply');call(GD,'setColor',V,[I],[0,1]);num(3,2);call(GD,'setStroke',V,[I,I],[0,3,4]);call(View,'setBackground',V,[Draw],[p,0]);call(TV,'setTextColor',V,[I],[p,2]);ret()
 },9),
 method('onFocusChange',V,[View,Z],({stat,ret})=>{stat(A,'paint',V,[View,Z],[14,15]);ret()}),
 method('run',V,[],({p,stat,num,get,call,branch,label,text,cast,ret,w})=>{
 call(Act,'isDestroyed',Z,[],[p],5);branch(0x39|5<<8,'end');num(0,1);call(Act,'findViewById',View,[I],[p,0],1);branch(0x38|1<<8,'end');cast(1,TV)
 text(2,'Сервер остановлен');get(3,S,'server',Proc);branch(0x38|3<<8,'status')
 call(Proc,'isAlive',Z,[],[3],4);branch(0x38|4<<8,'status')
 text(2,'●   Сервер запущен')
 label('status');call(TV,'setText',V,[Seq],[1,2])
 w(0x0416,1200)
 call(View,'postDelayed',Z,[Run,'J'],[1,p,4,5])
 label('end');ret()
 }),
 method('onClick',V,[View],api=>{
 const {p,call,init,newObj,num,text,branch,label,ret,get,w,trap,stat}=api
 call(View,'getId',I,[],[15],2);num(3,10);branch(0x32|2<<8|3<<12,'settings');
 get(3,S,'server',Proc);branch(0x38|3<<8,'start');call(Proc,'isAlive',Z,[],[3],4);branch(0x38|4<<8,'start')
 label('open')
 newObj(3,WV);init(WV,[Ctx],[3,p]);num(5,901);call(View,'setId',V,[I],[3,5]);call(WV,'getSettings',WS,[],[3],4);num(5,1)
 call(WS,'setJavaScriptEnabled',V,[Z],[4,5]);call(WS,'setDomStorageEnabled',V,[Z],[4,5])
 num(5,0);call(WS,'setAllowFileAccess',V,[Z],[4,5]);call(WS,'setAllowContentAccess',V,[Z],[4,5])
 call(Act,'setContentView',V,[View],[p,3]);newObj(4,Links);init(Links,[],[4]);call(WV,'setWebViewClient',V,[WC],[3,4])
 num(4,1);call(View,'setFocusableInTouchMode',V,[Z],[3,4]);call(View,'requestFocus',Z,[],[3])
 playerRead(api,p,4);playerNum(api,4)
 players.forEach((v,i)=>{num(0,i);branch(0x33|1<<8,'p'+i);text(5,panel.replaceAll('PLAYERNAME',v));branch(0x29,'showPanel');label('p'+i)})
 text(5,'');label('showPanel');text(4,'http://127.0.0.1:8090/');text(6,'text/html');text(7,'UTF-8');num(8,0)
 w(0x0674,api.ref.method(WV,'loadDataWithBaseURL',V,[Str,Str,Str,Str,Str]),3)
 label('opened');ret()
 label('noWebView');w(0x000d);text(1,'AVStream');text(2,'WebView unavailable');stat(Log,'e',I,[Str,Str,'Ljava/lang/Throwable;'],[1,2,0]);ret()
 trap('open','opened','noWebView')
 label('settings');stat(pkg+'SettingsActivity;','open',V,[Act],[p]);ret()
 label('start');start(api);ret()
 })
]}
activity.interfaces.push('Landroid/view/View$OnFocusChangeListener;')
const FI='Ljava/io/FileInputStream;'
const act=(api,n,ret,args,regs,dest)=>api.stat(A,n,ret,args,regs,dest)
activity.methods.push(
method('file',File,[Ctx,Str],({p,num,call,newObj,init,w})=>{
 num(0,0);call(Ctx,'getExternalFilesDir',File,[Str],[14,0],1)
 newObj(2,File);init(File,[File,Str],[2,1,15]);w(0x211)
},9),
method('read',Str,[Ctx,Str],api=>{
 const {call,init,newObj,num,array,label,branch,trap,w,text}=api
 label('begin');act(api,'file',File,[Ctx,Str],[14,15],0)
 call(File,'isFile',Z,[],[0],1);branch(0x38|1<<8,'empty')
 newObj(1,FI);init(FI,[File],[1,0]);num(2,384);array(3,2,'[B')
 call(FI,'read',I,['[B'],[1,3],4);call(FI,'close',V,[],[1])
 branch(0x3d|4<<8,'empty');newObj(5,Str);num(6,0)
 init(Str,['[B',I,I],[5,3,6,4]);call(Str,'trim',Str,[],[5],0)
 label('end');w(0x11);label('err');w(0x0d);label('empty');text(0,'');w(0x11)
 trap('begin','end','err')
},9),
method('write',Z,[Ctx,Str,Str],api=>{
 const {label,trap,call,newObj,init,w,num,text}=api
 label('begin');act(api,'file',File,[Ctx,Str],[13,14],0);text(1,'.tmp');call(Str,'concat',Str,[Str],[14,1],2)
 act(api,'file',File,[Ctx,Str],[13,2],3)
 newObj(4,FO);init(FO,[File],[4,3]);call(Str,'getBytes','[B',[],[15],5)
 call(FO,'write',V,['[B'],[4,5]);call(FO,'close',V,[],[4]);call(File,'renameTo',Z,[File],[3,0],2)
 label('end');w(0x20f);label('fail');w(0x0d);num(2,0);w(0x20f);trap('begin','end','fail')
},9),
)
const WC='Landroid/webkit/WebViewClient;', Links=pkg+'Links;', Uri='Landroid/net/Uri;', Magnet=pkg+'MagnetActivity;'
const players=['ViMu','Встроенный','Выбор Android']
const panel=fs.readFileSync(new URL('./panel.html',import.meta.url),'utf8')
function playerRead(api,ctx,r){
 api.text(9,'player.name');act(api,'read',Str,[Ctx,Str],[ctx,9],r)
}
function playerNum(api,r){
 const {text,call,branch,num,label}=api
 text(7,players[1]);call(Str,'equals',Z,[O],[r,7],8);branch(0x39|8<<8,'internal')
 text(7,players[2]);call(Str,'equals',Z,[O],[r,7],8);branch(0x39|8<<8,'chooser')
 num(1,0);branch(0x29,'chosen')
 label('internal');num(1,1);branch(0x29,'chosen')
 label('chooser');num(1,2);label('chosen')
}
const links={type:Links,super:WC,access:1,fields:[],interfaces:[],methods:[ctor(WC),
 method('shouldOverrideUrlLoading',Z,[WV,Str],api=>{
 const {p,label,num,text,call,w,branch,stat,init,newObj,trap}=api
 num(0,0);text(1,'http://127.0.0.1:8090/');call(Str,'startsWith',Z,[Str],[15,1],2)
 branch(0x38|2<<8,'handled')
 text(1,'http://127[.]0[.]0[.]1:8090/stream/[^?#]+[?]link=[0-9a-fA-F]{40}&index=[0-9]+&play')
 call(Str,'matches',Z,[Str],[15,1],2);branch(0x38|2<<8,'normal')
 call(View,'getContext',Ctx,[],[14],3)
 playerRead(api,3,4);playerNum(api,4)
 num(5,1);branch(0x32|1<<8|5<<12,'normal')
 text(4,'android.intent.action.VIEW');newObj(5,Intent);init(Intent,[Str],[5,4])
 stat(Uri,'parse',Uri,[Str],[15],6);text(7,'video/*');call(Intent,'setDataAndType',Intent,[Uri,Str],[5,6,7])
 branch(0x39|1<<8,'ask')
 text(7,'net.gtvbox.vimuhd');call(Intent,'setPackage',Intent,[Str],[5,7])
 label('attempt');call(Ctx,'startActivity',V,[Intent],[3,5]);label('after');branch(0x29,'launched')
 label('missing');w(0x000d);num(7,0);call(Intent,'setPackage',Intent,[Str],[5,7])
 label('ask');text(7,'Выберите плеер');stat(Intent,'createChooser',Intent,[Intent,Seq],[5,7],8)
 label('pickerStart');call(Ctx,'startActivity',V,[Intent],[3,8]);label('launched')
 call(View,'getId',I,[],[14],0);num(2,902);branch(0x33|2<<12,'handled')
 api.cast(3,Act);call(Act,'finish',V,[],[3]);branch(0x29,'handled')
 label('noPlayer');w(0x000d);text(4,'window.playerError && window.playerError()');num(6,0)
 call(WV,'evaluateJavascript',V,[Str,'Landroid/webkit/ValueCallback;'],[14,4,6])
 label('handled');num(0,1);w(0xf);label('normal');num(0,0);w(0xf)
 trap('attempt','after','missing')
 trap('pickerStart','launched','noPlayer')
 })
]}

const CC='Landroid/webkit/WebChromeClient;', Cinema=pkg+'Cinema;', LP='Landroid/view/WindowManager$LayoutParams;', BaseLP='Landroid/view/ViewGroup$LayoutParams;', WM='Landroid/view/WindowManager;', VM='Landroid/view/ViewManager;', Settings='Landroid/provider/Settings;'
const overlay=fs.readFileSync(new URL('./cinema.html',import.meta.url),'utf8')
const cinemaFlags=0x400|0x100|0x8 // FULLSCREEN, LAYOUT_IN_SCREEN, NOT_FOCUSABLE
const stageFlags=cinemaFlags|0x10 // NOT_TOUCHABLE only when fully transparent
function invokeInterface(api,t,n,args,regs){
 const [a,b,c=0]=regs
 api.w(0x72|regs.length<<12,api.ref.method(t,n,V,args),a|b<<4|c<<8)
}
// Schedule independently of timers in the detached Cinema WebView. Only one
// callback chain is allowed, and a stopped service invalidates old callbacks.
const Ticker=pkg+'CinemaTicker;', Handler='Landroid/os/Handler;'
const ticker={type:Ticker,super:O,access:1,interfaces:[Run],fields:[],methods:[ctor(O),
method('run',V,[],({p,get,call,branch,label,text,num,ret,w,trap,stat})=>{
 get(0,Cinema,'ticker',Ticker);branch(0x33|p<<12,'end')
 get(1,Cinema,'screen',WV);branch(0x38|1<<8,'end')
 // The staged surface is NOT visible. Only a successful reveal sets the tag.
 label('begin');call(View,'getTag',O,[],[1],6)
 branch(0x38|6<<8,'detached')
 call(View,'getParent','Landroid/view/ViewParent;',[],[1],6)
 label('detached')
 get(2,Magnet,'owner',Act);branch(0x38|2<<8,'normalPoll')
 text(2,'window.poll && window.poll(false,true)');branch(0x29,'evaluate')
 label('normalPoll')
 text(2,'window.poll && window.poll(true)');branch(0x39|6<<8,'evaluate')
 text(2,'window.poll && window.poll(false)')
 label('evaluate');num(3,0)
 call(WV,'evaluateJavascript',V,[Str,'Landroid/webkit/ValueCallback;'],[1,2,3])
 call(WV,'getTitle',Str,[],[1],4)
 text(5,'armed');call(Str,'equals',Z,[O],[5,4],6);branch(0x38|6<<8,'normal')
 w(0x0716,25);branch(0x29,'queue')
 label('normal');call(View,'getParent','Landroid/view/ViewParent;',[],[1],6);branch(0x38|6<<8,'idle')
 w(0x0716,250);branch(0x29,'queue')
 label('idle');w(0x0716,400)
 label('queue');get(9,Cinema,'handler',Handler);call(Handler,'postDelayed',Z,[Run,'J'],[9,p,7,8])
 label('end');ret()
 label('error');w(0x0d);text(1,'AVStream');text(2,'Cinema timer');stat(Log,'e',I,[Str,Str,'Ljava/lang/Throwable;'],[1,2,0])
 // Recover from a transient failure without creating a second callback chain.
 get(9,Cinema,'handler',Handler);branch(0x38|9<<8,'end')
 call(Handler,'removeCallbacks',V,[Run],[9,p]);w(0x0716,2000)
 call(Handler,'postDelayed',Z,[Run,'J'],[9,p,7,8]);ret()
 trap('begin','end','error')
})]}
const cinema={type:Cinema,super:CC,access:1,interfaces:[Run],fields:[{name:'screen',type:WV,access:9},{name:'ticker',type:Ticker,access:9},{name:'handler',type:Handler,access:9}],methods:[ctor(CC),
method('enabled',Z,[Ctx],api=>{
 const {stat,text,call,w,branch,label,num}=api
 stat(Settings,'canDrawOverlays',Z,[Ctx],[15],0);branch(0x38,'end')
 text(1,'cinema.mode');act(api,'read',Str,[Ctx,Str],[15,1],2);text(3,'on');call(Str,'equals',Z,[O],[3,2],0)
 label('end');w(0xf)
},9),
method('run',V,[],({stat,ret})=>{stat(Cinema,'hide',V,[],[]);ret()}),
method('hide',V,[],api=>{
 const {get,call,cast,text,label,branch,ret,trap,w,num}=api
 label('try');get(0,Cinema,'screen',WV);branch(0x38,'end')
 num(1,0);call(View,'setTag',V,[O],[0,1])
 call(View,'getParent','Landroid/view/ViewParent;',[],[0],1);branch(0x38|1<<8,'end')
 call(View,'getContext',Ctx,[],[0],2);text(3,'window');call(Ctx,'getSystemService',O,[Str],[2,3],4);cast(4,WM)
 invokeInterface(api,WM,'removeViewImmediate',[View],[4,0]);label('end');ret()
 label('err');w(0xd);ret();trap('try','end','err')
},9),
method('clear',V,[],({stat,get,branch,label,num,call,put,ret})=>{
 num(1,0);put(1,Cinema,'ticker',Ticker);put(1,Cinema,'handler',Handler)
 stat(Cinema,'hide',V,[],[]);get(0,Cinema,'screen',WV);branch(0x38,'end');num(1,0);put(1,Cinema,'screen',WV);call(WV,'destroy',V,[],[0]);label('end');ret()
},9),
method('onReceivedTitle',V,[WV,Str],api=>{
 const {p,get,call,stat,num,text,cast,label,branch,ret,trap,w,init,newObj}=api
 get(0,Cinema,'screen',WV);branch(0x33|14<<12,'end')
 label('try');text(0,'armed');call(Str,'equals',Z,[O],[0,15],1);branch(0x38|1<<8,'fadeCheck')
 text(1,'AVStream');text(2,'Cinema armed');stat(Log,'i',I,[Str,Str],[1,2])
 get(2,Cinema,'handler',Handler);get(3,Cinema,'ticker',Ticker);branch(0x38|3<<8,'end')
 call(Handler,'removeCallbacks',V,[Run],[2,3]);w(0x0416,25)
 call(Handler,'postDelayed',Z,[Run,'J'],[2,3,4,5])
 // Stage a transparent, non-focusable, non-touchable surface for one
 // short file selection. Do not fetch artwork or infer OK in this state.
 num(10,0);branch(0x29,'surface')
 label('fadeCheck');text(0,'fade');call(Str,'equals',Z,[O],[0,15],1);branch(0x38|1<<8,'checkShow')
 num(1,0);call(View,'setBackgroundColor',V,[I],[14,1]);ret()
 label('checkShow');text(0,'show');call(Str,'equals',Z,[O],[0,15],1);branch(0x39|1<<8,'display')
 text(0,'show2');call(Str,'equals',Z,[O],[0,15],1);branch(0x39|1<<8,'display')
 text(0,'buffer');call(Str,'equals',Z,[O],[0,15],1);branch(0x39|1<<8,'display')
 text(0,'buffer2');call(Str,'equals',Z,[O],[0,15],1);branch(0x38|1<<8,'off')
 label('display')
 // All accepted titles are constants. Do not log any file, URL, hash or movie name.
 text(1,'AVStream');text(2,'Cinema request ');call(Str,'concat',Str,[Str],[2,15],2);stat(Log,'i',I,[Str,Str],[1,2])
 num(10,1)
 label('surface')
 get(1,Magnet,'owner',Act);branch(0x39|1<<8,'off')
 call(View,'getContext',Ctx,[],[14],2);stat(Cinema,'enabled',Z,[Ctx],[2],3);branch(0x38|3<<8,'off')
 num(1,0);call(View,'setTag',V,[O],[14,1])
 branch(0x38|10<<8,'background')
 num(1,0xff090e1b)
 label('background');call(View,'setBackgroundColor',V,[I],[14,1])
 text(3,'window');call(Ctx,'getSystemService',O,[Str],[2,3],4);cast(4,WM)
 // Standby must pass all input. During playback preparation, use the
 // original non-focusable TV window so the D-pad stays with Prisma. The
 // visible surface does not pass pointer taps to controls behind the film.
 newObj(5,LP);num(6,2038);num(7,stageFlags);branch(0x38|10<<8,'flagsReady')
 num(7,cinemaFlags)
 label('flagsReady');num(8,-3);init(LP,[I,I,I],[5,6,7,8])
 num(9,-1);for(const n of ['width','height'])w(0x59|9<<8|5<<12,api.ref.field(BaseLP,n,I))
 text(6,'AVStream Standby');num(7,0);branch(0x38|10<<8,'params')
 text(6,'AVStream Cinema');num(7,f32(1))
 label('params');w(0x59|7<<8|5<<12,api.ref.field(LP,'alpha','F'))
 call(LP,'setTitle',V,[Seq],[5,6])
 call(View,'getParent','Landroid/view/ViewParent;',[],[14],1);branch(0x38|1<<8,'add')
 invokeInterface(api,VM,'updateViewLayout',[View,BaseLP],[4,14,5]);branch(0x29,'renew')
 label('add')
 invokeInterface(api,VM,'addView',[View,BaseLP],[4,14,5])
 label('renew');call(View,'removeCallbacks',Z,[Run],[14,p])
 w(0x16|6<<8,15500);branch(0x38|10<<8,'watchdog')
 call(View,'setTag',V,[O],[14,15])
 text(1,'AVStream');text(2,'Cinema attached');stat(Log,'i',I,[Str,Str],[1,2])
 w(0x16|6<<8,21000)
 label('watchdog');call(View,'postDelayed',Z,[Run,'J'],[14,p,6,7]);label('end');ret()
 label('err');w(0x0d);text(1,'AVStream');text(2,'Cinema window');stat(Log,'e',I,[Str,Str,'Ljava/lang/Throwable;'],[1,2,0])
 label('off');text(1,'AVStream');text(2,'Cinema hidden');stat(Log,'i',I,[Str,Str],[1,2])
 call(View,'removeCallbacks',Z,[Run],[14,p]);stat(Cinema,'hide',V,[],[]);ret();trap('try','end','err')
}),
method('watch',V,[Ctx],api=>{
 const {get,call,stat,num,text,put,label,branch,ret,trap,w,init,newObj}=api
 label('begin');stat(Cinema,'enabled',Z,[Ctx],[15],0);branch(0x39,'enabled');stat(Cinema,'clear',V,[],[]);ret()
 label('enabled');get(0,Cinema,'screen',WV);branch(0x39,'end')
 newObj(3,WV);init(WV,[Ctx],[3,15]);put(3,Cinema,'screen',WV);num(5,0);call(View,'setFocusable',V,[Z],[3,5]);call(View,'setClickable',V,[Z],[3,5]);call(View,'setLongClickable',V,[Z],[3,5])
 num(5,0);call(View,'setBackgroundColor',V,[I],[3,5])
 call(WV,'getSettings',WS,[],[3],4);num(5,1);call(WS,'setJavaScriptEnabled',V,[Z],[4,5])
 num(5,0);for(const n of ['setAllowFileAccess','setAllowContentAccess','setDomStorageEnabled'])call(WS,n,V,[Z],[4,5])
 num(5,2);call(WS,'setCacheMode',V,[I],[4,5])
 newObj(4,Cinema);init(Cinema,[],[4]);call(WV,'setWebChromeClient',V,[CC],[3,4])
 text(4,'http://127.0.0.1:8090/');text(5,overlay);text(6,'text/html');text(7,'UTF-8');num(8,0)
 w(0x0674,api.ref.method(WV,'loadDataWithBaseURL',V,[Str,Str,Str,Str,Str]),3)
 newObj(9,Handler);init(Handler,[],[9]);put(9,Cinema,'handler',Handler)
 newObj(10,Ticker);init(Ticker,[],[10]);put(10,Cinema,'ticker',Ticker)
 call(Handler,'post',Z,[Run],[9,10])
 label('end');ret();label('err');w(0x0d);text(1,'AVStream');text(2,'Cinema start');stat(Log,'e',I,[Str,Str,'Ljava/lang/Throwable;'],[1,2,0]);stat(Cinema,'clear',V,[],[]);ret();trap('begin','end','err')
},9)]}

const JSONObject='Lorg/json/JSONObject;', Bundle='Landroid/os/Bundle;', Base64='Landroid/util/Base64;'
const [pageStart,pageEnd]=externalPage(overlay).split('EXTERNAL_BASE64')
if(!pageStart || !pageEnd)throw Error('Missing external template')
const magnet={type:Magnet,super:Act,access:1,interfaces:[],fields:[{name:'owner',type:Act,access:9}],methods:[ctor(Act),
 method('onCreate',V,[Bundle],api=>{
  const {p,supercall,call,newObj,init,num,text,stat,put,branch,label,trap,w,ret}=api
  supercall(Act,'onCreate',V,[Bundle],[p,15])
  label('try')
  call(Act,'getIntent',Intent,[],[p],11);branch(0x38|11<<8,'stop')
  call(Intent,'getAction',Str,[],[11],1);text(2,'android.intent.action.VIEW');call(Str,'equals',Z,[O],[2,1],3);branch(0x38|3<<8,'stop')
  call(Intent,'getDataString',Str,[],[11],0);branch(0x38,'stop')
  text(1,'magnet:?');call(Str,'startsWith',Z,[Str],[0,1],2);branch(0x38|2<<8,'stop')
  call(Str,'length',I,[],[0],1);num(2,65536);branch(0x36|1<<8|2<<12,'stop')
  newObj(12,JSONObject);init(JSONObject,[],[12])
  const set=(key,r)=>{text(8,key);call(JSONObject,'put',JSONObject,[Str,O],[12,8,r])}
  set('link',0)
  // Referrer is a UX hint only. All input is validated, including Prisma's.
  for(const key of ['android.intent.extra.REFERRER','android.intent.extra.REFERRER_NAME']){
   text(1,key);call(Intent,'hasExtra',Z,[Str],[11,1],2);branch(0x39|2<<8,'extras')
  }
  call(Act,'getReferrer',Uri,[],[p],1);branch(0x38|1<<8,'extras')
  call(Uri,'toString',Str,[],[1],2);text(1,'android-app://top.rootu.prisma');call(Str,'equals',Z,[O],[1,2],3)
  branch(0x38|3<<8,'extras');text(1,'prisma');set('from',1)
  text(1,'AVStream');text(2,'External source Prisma');stat(Log,'i',I,[Str,Str],[1,2])
  label('extras')
  for(const key of ['title','poster','data','android.intent.extra.TITLE','name','backdrop','image']){
   text(1,key);call(Intent,'getStringExtra',Str,[Str],[11,1],2);branch(0x38|2<<8,'skip'+key)
   call(Str,'length',I,[],[2],3);num(4,key==='data'?65536:2048);branch(0x36|3<<8|4<<12,'skip'+key)
   set(key,2);text(4,'AVStream');text(5,'External field '+key);stat(Log,'i',I,[Str,Str],[4,5]);label('skip'+key)
  }
  playerRead(api,p,4);set('player',4)
  text(1,'cinema.mode');act(api,'read',Str,[Ctx,Str],[p,1],2);set('cinema',2)
  text(1,'startup.mode');act(api,'read',Str,[Ctx,Str],[p,1],2);set('mode',2)
  // Only base64, never raw extras or an incoming URL, enters the page.
  call(JSONObject,'toString',Str,[],[12],0);text(1,'UTF-8')
  call(Str,'getBytes','[B',[Str],[0,1],2);num(3,2)
  stat(Base64,'encodeToString',Str,['[B',I],[2,3],13)
  put(p,Magnet,'owner',Act);stat(Cinema,'hide',V,[],[]);start(api)
  newObj(3,WV);init(WV,[Ctx],[3,p]);num(5,902);call(View,'setId',V,[I],[3,5])
  num(5,0xff090e1b);call(View,'setBackgroundColor',V,[I],[3,5])
  call(WV,'getSettings',WS,[],[3],4);num(5,1);call(WS,'setJavaScriptEnabled',V,[Z],[4,5])
  num(5,0);for(const n of ['setAllowFileAccess','setAllowContentAccess','setDomStorageEnabled','setMediaPlaybackRequiresUserGesture'])call(WS,n,V,[Z],[4,5])
  num(5,2);call(WS,'setCacheMode',V,[I],[4,5])
  newObj(4,Links);init(Links,[],[4]);call(WV,'setWebViewClient',V,[WC],[3,4])
  const timing=pkg+'StartupLog;'
  newObj(4,timing);init(timing,[],[4]);call(WV,'setWebChromeClient',V,[CC],[3,4])
  call(Act,'setContentView',V,[View],[p,3])
  num(4,1);call(View,'setFocusableInTouchMode',V,[Z],[3,4]);call(View,'requestFocus',Z,[],[3])
  text(4,pageStart);call(Str,'concat',Str,[Str],[4,13],5);text(4,pageEnd);call(Str,'concat',Str,[Str],[5,4],5)
  text(4,'http://127.0.0.1:8090/');text(6,'text/html');text(7,'UTF-8');num(8,0)
  w(0x0674,api.ref.method(WV,'loadDataWithBaseURL',V,[Str,Str,Str,Str,Str]),3)
  text(1,'AVStream');text(2,'External start');stat(Log,'i',I,[Str,Str],[1,2])
  label('end');ret()
  label('error');w(0x0d);text(1,'AVStream');text(2,'External launch failed');stat(Log,'e',I,[Str,Str],[1,2])
  label('stop');call(Act,'finish',V,[],[p]);ret();trap('try','end','error')
 }),
 method('onStop',V,[],({p,supercall,call,ret})=>{
  supercall(Act,'onStop',V,[],[p]);call(Act,'finish',V,[],[p]);ret()
 }),
 method('onDestroy',V,[],({p,supercall,call,cast,num,get,put,branch,label,ret})=>{
  get(1,Magnet,'owner',Act);branch(0x33|1<<8|p<<12,'release')
  num(1,0);put(1,Magnet,'owner',Act)
  label('release');num(0,902);call(Act,'findViewById',View,[I],[p,0],1);branch(0x38|1<<8,'end')
  cast(1,WV);call(WV,'stopLoading',V,[],[1])
  call(View,'getParent','Landroid/view/ViewParent;',[],[1],2);branch(0x38|2<<8,'destroy');cast(2,VG)
  call(VG,'removeView',V,[View],[2,1]);label('destroy');call(WV,'destroy',V,[],[1])
  label('end');supercall(Act,'onDestroy',V,[],[p]);ret()
 })
]}

fs.writeFileSync(path.join(process.argv[2]||'stage','classes.dex'),build([activity,service,links,cinema,ticker,magnet],{}))







