// Offline tests. The injected GitHub client records actions in memory only.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {inspect, publish, publicText, readIdentity} from './publish.mjs'

const apk = process.argv[2] || path.join(import.meta.dirname,'dist','AVStream-1.8.1.apk')
const version=process.argv[3] || '1.8.1', code=Number(process.argv[4] || 21)
const real=inspect(apk,version,code)
assert.equal(real.sha, createHash('sha256').update(real.bytes).digest('hex'))
assert.deepEqual(readIdentity(real.bytes),{
  package:'ru.aleshkiss.avstream', versionName:version, versionCode:code
})
assert.throws(()=>inspect(apk,version,code+1),/манифестом/)
assert.throws(()=>inspect(apk,'1.2.999',code),/Ожидается/)
assert.throws(()=>inspect(apk,'1.08.0',code),/номер/)
assert.throws(()=>inspect(apk,version,0),/номер/)
assert.throws(()=>readIdentity(Buffer.alloc(22)),/компоненты/)
const dry=spawnSync(process.execPath,[path.join(import.meta.dirname,'publish.mjs'),
  '--apk',apk,'--version',version,'--code',String(code)],{
  encoding:'utf8', windowsHide:true, env:{...process.env,PATH:''}
})
assert.equal(dry.status,0,dry.stderr)
assert.match(dry.stdout,/Публикация не запускалась/)
assert.ok(dry.stdout.includes(real.sha))

const repo='aleshkiss-gif/AVStream', sha='1'.repeat(40)
const url='https://github.com/'+repo+'/tree/'+sha
const notes='Упростили настройки.\nОбновления можно проверять с пульта.'
const copy=publicText(notes,url)
assert.equal(copy.commit,sha)
assert.equal(copy.body,notes+'\n\nИсходный код '+url)
for(const text of ['https://test.com', '192.168.10.1', 'user@example.com', 'C:\\Users\\someone', 'ghp_example','\u202eопасно']) {
  assert.throws(()=>publicText(text,url))
}
for(const src of [undefined, url.replace(sha,'main'),url+'0',url+'?foo',url.replace('github.com','github.fake')]) {
  assert.throws(()=>publicText(notes,src))
}

const root='repos/'+repo
const prior={id:1,tag_name:'v1.0.0',prerelease:false,draft:false,
  assets:[{name:'AVStream-1.0.0.apk', label:'versionCode=1'}]}
function fake(overrides={}) {
  const events=[]
  const state={events,api(method,endpoint,body){
    events.push({method,endpoint,body})
    if (method==='GET' && endpoint===root) {
      return {full_name:repo,visibility:'public',permissions:{push:true},...overrides.meta}
    }
    if (method==='GET' && endpoint===root+'/commits/'+sha){
      if (overrides.empty) throw Error('empty')
      return {sha}
    }
    if (method==='GET' && endpoint===root+'/tags?per_page=100&page=1') return overrides.tags||[]
    if (method==='GET' && endpoint===root+'/releases?per_page=100&page=1') {
      const result=[...(overrides.releases||[prior])]
      if(this.draft) result.push(this.draft)
      if(this.draft && overrides.race) result.push({...prior,tag_name:'v99.5.0'})
      return result
    }
    if (method==='POST' && endpoint===root+'/releases') {
      assert.equal(body.draft,true)
      assert.equal(body.prerelease,false)
      assert.equal(body.target_commitish,sha)
      assert.equal(body.name,'AVStream '+version)
      assert.equal(body.tag_name,'v'+version)
      this.draft={...body,id:2,assets:[]}
      return this.draft
    }
    if (method==='GET' && endpoint===root+'/releases/2') return {...this.draft,...overrides.changed}
    if (method==='PATCH' && endpoint===root+'/releases/2') {
      assert.deepEqual(body,{draft:false,make_latest:'true'})
      return this.final={...this.draft,...body}
    }
    if(method==='GET' && endpoint===root+'/releases/latest') return overrides.oldLatest?prior:this.final
    throw Error('unexpected API call')
  },upload(target,tag,staged,label){
    assert.equal(target,repo)
    assert.equal(tag,'v'+version)
    assert.equal(label,'versionCode='+code)
    assert.equal(staged,real.name)
    events.push({method:'UPLOAD'})
    this.draft.assets.push({name:real.name,label,size:real.size,state:'uploaded',digest:'sha256:'+real.sha,...overrides.asset})
  }}
  return state
}
function run(client) {return publish(client,repo,real,copy,real.name)}
for(const options of [{releases:[]},{}]){
  const ok=fake(options)
  assert.equal(run(ok),'https://github.com/'+repo+'/releases/tag/'+real.tag)
  assert.deepEqual(ok.events.map(x=>x.method).filter(m=>m!=='GET'),['POST','UPLOAD','PATCH'])
}
for(const blocked of [{empty:true},{meta:{visibility:'private'}},{meta:{archived:true}},
  {meta:{full_name:'someone/else'}},{tags:[{name:real.tag}]},
  {tags:[{name:'v99.0.0'}]},{releases:[{...prior,tag_name:real.tag,draft:true}]},
  {releases:[{...prior,assets:[{name:'AVStream-1.0.0.apk',label:null}]}]},
  {releases:[{...prior,assets:[{name:'AVStream-1.0.0.apk',label:'versionCode='+code}]}]}]) {
  const c=fake(blocked)
  assert.throws(()=>run(c))
  assert.ok(c.events.every(e=>e.method==='GET'))
}
for (const blocked of [{asset:{size:3}},{asset:{state:'starter'}},{asset:{digest:null}},
  {asset:{digest:'sha256:'+'f'.repeat(64)}},{asset:{name:'bad.apk'}},
  {asset:{label:'versionCode=5555'}},{changed:{body:'edited'}},{changed:{assets:[]}},
  {changed:{target_commitish:'main'}},{race:true}]) {
  const c=fake(blocked)
  assert.throws(()=>run(c))
  assert.ok(c.events.some(e=>e.method==='UPLOAD'))
  assert.ok(c.events.every(e=>e.method!=='PATCH'))
}
assert.throws(()=>run(fake({oldLatest:true})),/Latest/)
console.log('OK: offline APK identity, dry run, public notes, draft verification, no overwrites or rollbacks, digest, publish and latest checks')

