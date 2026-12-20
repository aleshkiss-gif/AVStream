import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const here=path.dirname(fileURLToPath(import.meta.url))
const run=(...a)=>execFileSync('go',a,{encoding:'utf8'}).trim()
const src=JSON.parse(run("mod","download","-json","github.com/anacrolix/utp@v0.2.0"))
if(!src.Sum || !fs.readFileSync('go.sum','utf8').includes('github.com/anacrolix/utp v0.2.0 '+src.Sum)) throw Error('unexpected uTP')
const dst=path.resolve('av-utp')
fs.mkdirSync(dst,{recursive:true})
for (const n of fs.readdirSync(src.Dir)) if(/\.go$|^go\.(mod|sum)$|^LICENSE$/.test(n)){
 let s=fs.readFileSync(path.join(src.Dir,n),'utf8')
 if(n==='socket.go'){
  if(!s.includes('go s.reader()')) throw Error('unexpected source')
  s=s.replace('go s.reader()',`if udp, ok := pc.(*net.UDPConn); ok {
        mu.Lock()
        if !s.destroyed.IsSet() {
            s.wgReadWrite.Add(1)
            go s.avReader(udp)
        }
        mu.Unlock()
    } else {
        go s.reader()
    }`)
 }
 fs.writeFileSync(path.join(dst,n),s)
}
for(const name of ['avqueue.go','avqueue_test.go']) if(fs.existsSync(path.join(here,name)))fs.copyFileSync(path.join(here,name),path.join(dst,name))
run('mod','edit','-replace=github.com/anacrolix/utp=./av-utp')

