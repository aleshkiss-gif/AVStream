// Android binary XML, resource table and original TV artwork for AVStream.
// Node 22+ only. Usage: node manifest.mjs <APK staging directory>
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {deflateSync,crc32} from 'node:zlib';
import {strict as assert} from 'node:assert';

const out=process.argv[2];
if(!out) throw Error('Expected an APK staging directory');
const pkg='ru.aleshkiss.avstream';
const code=Number(process.env.AV_VERSION_CODE || 1);
const version=process.env.AV_VERSION_NAME || '1.0';
assert(Number.isInteger(code)&&code>0&&code<2147483648);
const cat=(...chunks)=>Buffer.concat(chunks.flat());
const u16=x=>{let b=Buffer.alloc(2);b.writeUInt16LE(x);return b};
const u32=x=>{let b=Buffer.alloc(4);b.writeUInt32LE(x>>>0);return b};
const pad4=b=>cat(b,Buffer.alloc((4-b.length%4)%4));
function chunk(type,header=Buffer.alloc(0),body=Buffer.alloc(0)){
  const size=8+header.length+body.length;
  assert.equal(size%4,0);
  return cat(u16(type),u16(header.length+8),u32(size),header,body);
}
function stringPool(strings){
  let length=0, offsets=[];
  const data=strings.map(s=>{
    assert(s.length<32768);
    offsets.push(u32(length));
    const bytes=cat(u16(s.length),Buffer.from(s,'utf16le'),u16(0));
    length+=bytes.length;
    return bytes;
  });
  return chunk(1,cat(u32(strings.length),u32(0),u32(0),u32(28+4*strings.length),u32(0)),
               cat(offsets,pad4(cat(data))));
}
const tv='android.software.leanback';
const drawables=['av_stream','tv_banner','status_icon','cinema_bg'];
const paths=drawables.map(d=>'res/drawable/'+d+'.png');
const appIcon=0x7f010000;
function value(type,data){return cat(u16(8),Buffer.from([0,type]),u32(data))}

function resources(){
  const pkgName=Buffer.alloc(256);pkgName.write(pkg,'utf16le');
  const types=stringPool(['drawable']);
  const keys=stringPool(drawables);
  const n=drawables.length;
  const typeAndCount=cat(u32(1),u32(n));
  const spec=chunk(0x0202,typeAndCount,Buffer.alloc(4*n));
  const config=Buffer.alloc(64);
  config.writeUInt32LE(config.length);
  config.writeUInt16LE(0xffff,14); // nodpi
  const offset=20+config.length+4*n;
  const entries=drawables.map((_,i)=>cat(u16(8),u16(0),u32(i),value(3,i)));
  const type=chunk(0x0201,cat(typeAndCount,u32(offset),config),
                   cat(drawables.map((_,i)=>u32(i*16)),entries));
  const header=cat(u32(127),pkgName,u32(288),u32(1),u32(288+types.length),u32(n),u32(0));
  const pack=chunk(0x0200,header,cat(types,keys,spec,type));
  return chunk(2,u32(1),cat(stringPool(paths),pack));
}

function manifest(){
  const android='http://schemas.android.com/apk/res/android';
  const attrs={theme:0x01010000,label:0x01010001,icon:0x01010002,name:0x01010003,
    exported:0x01010010,excludeFromRecents:0x01010017,screenOrientation:0x0101001e,
    scheme:0x01010027,minSdkVersion:0x0101020c,
    versionCode:0x0101021b,versionName:0x0101021c,targetSdkVersion:0x01010270,
    allowBackup:0x01010280,required:0x0101028e,banner:0x010103f2,
    extractNativeLibs:0x010104ea,usesCleartextTraffic:0x010104ec,foregroundServiceType:0x01010599};
  const strings=Object.keys(attrs);
  const idx=s=>{let i=strings.indexOf(s);return i===-1?strings.push(s)-1:i};
  const ref=x=>[1,x];
  const nodes=[];
  let line=1;
  function node(t,ext){nodes.push(chunk(t,cat(u32(line++),u32(-1)),ext))}
  const ns=cat(u32(idx('android')),u32(idx(android)));
  const element=(tag,properties={},children=()=>{})=>{
    const name=cat(u32(-1),u32(idx(tag)));
    const fields=Object.entries(properties)
      .sort(([a],[b])=>(attrs[a]??0xffffffff)-(attrs[b]??0xffffffff))
      .map(([k,v])=>{
        assert(k==='package'||Object.hasOwn(attrs,k));
        const [type,data]=typeof v==='string'?[3,idx(v)]:typeof v==='boolean'?[18,v?-1:0]:
                          typeof v==='number'?[16,v]:v;
        return cat(u32(k==='package'?-1:idx(android)),u32(idx(k)),u32(type===3?data:-1),value(type,data));
      });
    node(0x0102,cat(name,u16(20),u16(20),u16(fields.length),u16(0),u16(0),u16(0),fields));
    children();
    node(0x0103,name);
  };
  node(0x0100,ns);
  element('manifest',{package:pkg,versionCode:code,versionName:version},()=>{
    element('uses-sdk',{minSdkVersion:28,targetSdkVersion:34});
    for(let perm of ['SYSTEM_ALERT_WINDOW','INTERNET','ACCESS_NETWORK_STATE','FOREGROUND_SERVICE',
                     'FOREGROUND_SERVICE_DATA_SYNC','WAKE_LOCK','POST_NOTIFICATIONS','REQUEST_INSTALL_PACKAGES'])
      element('uses-permission',{name:'android.permission.'+perm});
    for(let name of [tv,'android.hardware.touchscreen'])element('uses-feature',{name,required:false});
    element('application',{theme:ref(0x0103022f),label:'AVStream',icon:ref(appIcon),banner:ref(appIcon+1),
                         allowBackup:false,extractNativeLibs:true,usesCleartextTraffic:true},()=>{
      element('activity',{name:'.MainActivity',exported:true,screenOrientation:0},()=>{
        element('intent-filter',{},()=>{
          element('action',{name:'android.intent.action.MAIN'});
          element('category',{name:'android.intent.category.LAUNCHER'});
          element('category',{name:'android.intent.category.LEANBACK_LAUNCHER'});
        });
      });
      element('activity',{name:'.MagnetActivity',exported:true,excludeFromRecents:true,screenOrientation:0},()=>{
        element('intent-filter',{},()=>{
          element('action',{name:'android.intent.action.VIEW'});
          element('category',{name:'android.intent.category.DEFAULT'});
          element('category',{name:'android.intent.category.BROWSABLE'});
          element('data',{scheme:'magnet'});
        });
      });
      element('activity',{name:'.SettingsActivity',exported:false,screenOrientation:0});
      element('receiver',{name:'.InstallBridge',exported:false});
      element('service',{name:'.StreamService',exported:false,foregroundServiceType:[17,1]});
    });
  });
  node(0x0101,ns);
  return chunk(3,undefined,cat(stringPool(strings),chunk(0x0180,undefined,cat(Object.values(attrs).map(u32))),nodes));
}

// Renderer uses a supersampled vector mask and procedural gold and indigo gradients.
const clamp=x=>Math.max(0,Math.min(x,1));
const lerp=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*clamp(f));
const grad=(a,b,c,t)=>t<0.44?lerp(a,b,t/0.44):lerp(b,c,(t-0.44)/0.56);
function poly(points){
  return (x,y)=>{
    let c=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [a,b]=points[i], [u,v]=points[j];
      if((b>y)!==(v>y)&&x<(u-a)*(y-b)/(v-b)+a)c=!c;
    }
    return c;
  };
}
const legs=poly([[9,81],[42,15],[45,12],[55,12],[58,15],[91,81],[73,81],[50,34],[27,81]]);
const play=poly([[42,57],[43.5,56],[65,69],[44,82],[42,81]]);
function mark(x,y){
  if(x<8||x>92||y<11||y>83)return 0;
  return legs(x,y)?1:play(x,y)?2:0;
}
function gold(x,y,m){
  const t=(0.43*x+y-12)/110;
  if(m===2)return lerp([255,246,193],[255,166,43],(y-55)/29);
  return grad([255,183,63],[255,238,172],[207,107,14],t);
}
function bg(x,y){
  const fade=(a,b,w,h)=>Math.exp(-((x-a)*(x-a)/(w*w)+(y-b)*(y-b)/(h*h)));
  let p=lerp([6,10,20],[26,38,61],fade(.13,0,.8,.68));
  p=lerp(p,[45,42,49],fade(.68,1,.62,.55)*.76);
  return p;
}
// Mono-width geometry for AVSTREAM.
function stroke(ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay;
  return (x,y)=>{
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy));
    return (x-ax-dx*t)**2+(y-ay-dy*t)**2<=.67**2;
  };
}
const path=(...pts)=>pts.slice(1).map((p,i)=>stroke(...pts[i],...p));
const glyphs=[
  [...path([0,10],[3.6,0],[4.4,0],[8,10]),stroke(1.6,6.6,6.4,6.6)],
  path([0,0],[3.6,10],[4.4,10],[8,0]),
  path([7.4,.8],[6.3,.16],[4.7,0],[2.5,.1],[1,.77],[.36,2.1],[.5,3.3],[1.5,4.2],[6.25,5.6],[7.38,6.4],[7.6,7.8],[7,9],[5.6,9.8],[3.5,10],[1.6,9.75],[.3,9]),
  [stroke(.2,0,7.8,0),stroke(4,0,4,10)],
  [...path([.67,10],[.67,0],[4.82,0],[6.35,.35],[7.23,1.35],[7.4,2.8],[7,4.1],[5.93,5],[4.57,5.25],[.67,5.25]),stroke(4.34,5.25,7.75,10)],
  [...path([7,0],[.67,0],[.67,10],[7.1,10]),stroke(.67,4.82,6.43,4.82)],
  null,
  path([.1,10],[.1,0],[.4,0],[4,6],[7.6,0],[7.9,0],[7.9,10])
];
glyphs[6]=glyphs[0];
function artwork(x,y,banner=false,mono=false){
  if(!banner && !mono){
    const d=(Math.max(0,Math.abs(x-.5)-.295)**2+Math.max(0,Math.abs(y-.5)-.295)**2);
    if(d>.205**2)return [0,0,0,0];
  }
  const mx=banner?(x*320-13)/.84:x*100,my=banner?(y*180-51)/.84:y*100+2;
  const m=mark(mx,my);
  if(mono)return [255,255,255,m?255:0];
  if(m)return [...gold(mx,my,m),255];
  if(banner){
    const gx=(x*320-105)/2.19,gy=(y*180-78.9)/2.22,idx=Math.floor((gx+1.3)/10.88);
    if(idx>=0&&idx<8&&gy>-.7&&gy<10.7&&glyphs[idx].some(f=>f(gx-idx*10.88,gy)))
      return [...(idx<2?[255,211,125]:[244,246,251]),255];
  }
  let base=bg(x,y);
  if(banner){
    for(let i=0;i<6;i++){
      const d=(x-.86)**2+((y+1.35)*.5625)**2;
      const t=Math.abs(Math.sqrt(d)-1.17-.045*i);
      if(t<.0017)base=lerp(base,[240,177,76],.16*(1-t/.0017));
    }
  }
  return [...base,255];
}
const be=x=>{const b=Buffer.alloc(4);b.writeUInt32BE(x>>>0);return b};
function png(w,h,banner=false,mono=false){
  const part=(name,b)=>cat(be(b.length),Buffer.from(name),b,be(crc32(cat(Buffer.from(name),b))));
  const buf=Buffer.alloc(h*(1+w*4));
  const S=3;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const pixel=[0,0,0,0];
    for(let j=0;j<S;j++)for(let i=0;i<S;i++){
      const c=artwork((x+(i+.5)/S)/w,(y+(j+.5)/S)/h,banner,mono);
      for(let k=0;k<3;k++)pixel[k]+=c[k]*c[3];
      pixel[3]+=c[3];
    }
    const pos=y*(w*4+1)+1+x*4;
    for(let k=0;k<3;k++)buf[pos+k]=Math.round(pixel[k]/(pixel[3]||1));
    buf[pos+3]=Math.round(pixel[3]/(S*S));
  }
  return cat(Buffer.from('89504e470d0a1a0a','hex'),part('IHDR',cat(be(w),be(h),Buffer.from([8,6,0,0,0]))),
    part('IDAT',deflateSync(buf,{level:9})),part('IEND',Buffer.alloc(0)));
}
mkdirSync(join(out,'res','drawable'),{recursive:true});
writeFileSync(join(out,'AndroidManifest.xml'),manifest());
writeFileSync(join(out,'resources.arsc'),resources());
writeFileSync(join(out,paths[0]),png(192,192));
writeFileSync(join(out,paths[1]),png(320,180,true));
writeFileSync(join(out,paths[2]),png(96,96,false,true));




function cinemaPattern(){
 const W=1920,H=1080,buf=Buffer.alloc(H*(1+4*W))
 const part=(name,b)=>cat(be(b.length),Buffer.from(name),b,be(crc32(cat(Buffer.from(name),b))))
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const k=y*(1+W*4)+x*4+1,shine=Math.exp(-(((x-970)/780)**2+((y-345)/530)**2))
   buf[k]=8+shine*12;buf[k+1]=12+shine*15;buf[k+2]=21+shine*21;buf[k+3]=255
 }
 for(let j=-1;j<8;j++)for(let i=-1;i<12;i++){
  const cx=95+i*193+(j%2)*87,cy=56+j*166,ang=.34*Math.sin(i*37+j*5),scale=.81+.12*Math.cos(i*13+j*23)
  const strength=(.25+.75*clamp((Math.hypot((cx-960)/1.6,cy-540)-160)/290))*(.77+.23*Math.cos(j*65+i*32))
  if(strength<.28)continue
  const lines=[]
  function line(...p){for(let n=2;n<p.length;n+=2)lines.push(stroke(p[n-2],p[n-1],p[n],p[n+1]))}
  function circle(x,y,r){lines.push((a,b)=>Math.abs(Math.hypot(a-x,b-y)-r)<.67)}
  switch((i*3+j*5+90)%7){
   case 0:line(-32,-12,32,-12,24,36,-24,36,-32,-12);for(let n=-2;n<=2;n++)line(n*11,-11,n*8,35)
    line(-31,-12,-36,-19,-34,-26,-28,-29,-22,-28,-20,-35,-10,-38,-4,-34,3,-40,11,-39,18,-32,23,-34,30,-31,31,-26,37,-21,32,-12);break
   case 1:line(-39,-8,39,-8,39,33,-39,33,-39,-8,-42,-22,35,-39,38,-25,-39,-8);for(let n=-30;n<34;n+=18)line(n,-24-(n+30)*.22,n+9,-12-(n+30)*.22);line(-38,4,38,4);line(-25,17,5,17);break
   case 2:circle(0,0,36);circle(0,0,5);for(let n=0;n<5;n++)circle(21*Math.sin(n*1.257),21*Math.cos(n*1.257),8);line(0,36,44,36);break
   case 3:line(-43,-25,43,-25,43,-9,36,-5,36,5,43,9,43,25,-43,25,-43,9,-36,5,-36,-5,-43,-9,-43,-25);for(let n=-24;n<24;n+=10)line(19,n,19,n+5);line(-16,-12,4,0,-16,12,-16,-12);break
   case 4:line(-42,-23,10,-23,10,23,-42,23,-42,-23,10,-23,10,-10,37,-24,37,24,10,10);circle(-28,-11,4);break
   case 5:line(-43,-29,43,-29,43,29,-43,29,-43,-29);for(let n=-38;n<39;n+=12)for(let y of [-23,23])line(n,y,n+5,y);line(-42,-17,42,-17);line(-42,17,42,17);line(-9,-11,11,0,-9,11,-9,-11);break
   case 6:line(-42,-12,-8,-12,-4,-7,4,-7,8,-12,42,-12,38,8,31,15,12,15,5,9,4,0,-4,0,-5,9,-12,15,-31,15,-38,8,-42,-12);line(-41,-12,-27,-29,-18,-29);line(41,-12,27,-29,18,-29);break
  }
  for(let y=Math.max(0,cy-55);y<Math.min(H,cy+55);y++)for(let x=Math.max(0,cx-55);x<Math.min(W,cx+55);x++){
    const a=((x-cx)*Math.cos(ang)+(y-cy)*Math.sin(ang))/scale,b=(-(x-cx)*Math.sin(ang)+(y-cy)*Math.cos(ang))/scale
    let l=0;for(let dx of [-.38,.38])for(let dy of [-.38,.38])if(lines.some(f=>f(a+dx,b+dy)))l+=.25
    let k=y*(1+W*4)+x*4+1;for(let n=0;n<3;n++)buf[k+n]+=Math.round(strength*l*((i+j)%3===0?[38,29,18]:[25,29,36])[n])
  }
 }
 return cat(Buffer.from('89504e470d0a1a0a','hex'),part('IHDR',cat(be(W),be(H),Buffer.from([8,6,0,0,0]))),part('IDAT',deflateSync(buf,{level:6})),part('IEND',Buffer.alloc(0)))
}
writeFileSync(join(out,paths[3]),cinemaPattern())

