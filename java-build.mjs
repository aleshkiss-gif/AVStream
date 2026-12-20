import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawnSync} from 'node:child_process'
const out=path.resolve(process.argv[2])
const jar=process.env.ANDROID_JAR || path.join(process.env.ANDROID_HOME||'', 'platforms/android-34/android.jar')
const d8=process.env.D8_JAR || path.join(process.env.ANDROID_HOME||'', 'build-tools/34.0.0/lib/d8.jar')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'av-dex-'))
function tool(cmd,argv) {
 const res=spawnSync(process.env.JAVA_HOME?path.join(process.env.JAVA_HOME,'bin',cmd+(process.platform==='win32'?'.exe':'')):cmd,argv,
 {stdio:'inherit',windowsHide:true})
 if(res.status!==0) throw res.error || Error(cmd+' failed')
}
try {
 const stubs=path.join(temp,'Link.java')
 fs.writeFileSync(stubs,`package ru.aleshkiss.avstream;
import android.content.Context;
class MainActivity {
 public static native String read(Context c,String key);
 public static native boolean write(Context c,String key,String value);
}
class StreamService {public static Process server;}
`)
 const link=path.join(temp,'link'), classes=path.join(temp,'classes')
 for (const dir of [link,classes])fs.mkdirSync(dir)
 tool('javac',['--release','8','-encoding','UTF-8','-cp',jar,'-d',link,stubs])
 const input=fs.readdirSync('java').filter(n=>n.endsWith('.java')).map(n=>path.join('java',n))
 tool('javac',['--release','8','-encoding','UTF-8','-cp',jar+path.delimiter+link,'-d',classes,...input])
 const compiled=fs.readdirSync(classes,{recursive:true}).filter(n=>n.endsWith('.class')).map(n=>path.join(classes,n))
 tool('java',['-cp',d8,'com.android.tools.r8.D8','--release','--min-api','28','--lib',jar,'--classpath',link,'--output',temp,...compiled])
 fs.copyFileSync(path.join(temp,'classes.dex'),path.join(out,'classes2.dex'))
}finally{fs.rmSync(temp,{recursive:true,force:true})}
