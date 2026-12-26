// AVStream release helper, Node 22.2+. No network without an explicit --publish.
// Only the verified APK is sent as a binary. Publish the reviewed sources separately.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {parseArgs} from 'node:util'

const repository = 'aleshkiss-gif/AVStream'
const packageName = 'ru.aleshkiss.avstream'
const certificate = '13:14:5A:23:F0:37:8C:1A:B5:7E:9B:D4:B8:AA:36:CC:8B:4F:9A:AA:82:A6:86:8E:0F:53:FE:3A:9F:C1:08:90'
const semver = /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
function requireThat(ok, why) { if (!ok) throw Error(why) }

const usage = [
  'node publish.mjs --apk AVStream-1.8.1.apk --version 1.8.1 --code 21',
  'Без --publish выполняется только проверка локальных файлов.',
  'Для публикации в ' + repository + ' дополнительно укажите',
  '--publish --notes notes.txt --reviewed-source https://github.com/' + repository + '/tree/<SHA>',
  'Перед этим проверьте публичный текст изменений и разместите исходники для этой сборки.',
  'Используйте полный SHA проверенного коммита. Будет опубликован только подписанный APK, описание и ссылка на исходники.',
  'Для обращения к GitHub требуется авторизованный GitHub CLI (gh).'
].join('\n')

// Accept only the stored ZIP entries produced by apk.mjs. Never package a whole directory.
function manifestBytes(apk) {
  const end = apk.length - 22
  const u32 = n => apk.readUInt32LE(n)
  const u16 = n => apk.readUInt16LE(n)
  const names = new Set()
  let manifest
  let at = u32(end + 16)
  const accepted = /^(?:AndroidManifest\.xml|classes(?:[2-9]|[1-9]\d+)?\.dex|lib\/(?:arm64-v8a|armeabi-v7a)\/libtorrserver\.so|resources\.arsc|res\/drawable\/(?:av_stream|tv_banner|status_icon|cinema_bg)\.png)$/
  for (let i=0; i<u16(end+10); ++i) {
    const local = u32(at+42), len = u16(at+28)
    const name = apk.toString('utf8',at+46,at+46+len)
    requireThat(accepted.test(name) && !names.has(name), 'Неожиданный файл или дубликат в APK.')
    requireThat(u16(at+10) === 0 && u16(local+8) === 0 && u16(local+26) === len &&
      apk.toString('utf8',local+30,local+30+len) === name &&
      u32(at+20) === u32(local+18) && u32(at+20) === u32(at+24), 'Неожиданная упаковка APK.')
    names.add(name)
    if (name === 'AndroidManifest.xml') {
      const start = local+30+len+u16(local+28)
      manifest = apk.subarray(start,start+u32(at+20))
    }
    at += 46+len+u16(at+30)+u16(at+32)
  }
  requireThat(at === end && manifest && names.has('classes.dex') && names.has('lib/armeabi-v7a/libtorrserver.so') && names.has('lib/arm64-v8a/libtorrserver.so'),
    'В APK отсутствуют компоненты AVStream.')
  return manifest
}

// Read the signed binary AndroidManifest.xml itself, not the filename or environment.
export function readIdentity(apk) {
  const xml = manifestBytes(apk)
  const valid = ok => requireThat(ok, 'Неверный манифест AVStream.')
  const u16 = n => xml.readUInt16LE(n)
  const u32 = n => xml.readUInt32LE(n)
  valid(u16(0) === 3 && u16(2) === 8 && u32(4) === xml.length)
  let string, resource
  for (let at=8; at<xml.length;) {
    const kind = u16(at), header = u16(at+2), size = u32(at+4), end = at+size
    valid(header>=8 && size>=header && end<=xml.length)
    if (kind === 1) {
      // The project's pool uses short UTF-16LE strings with a trailing NUL.
      const count = u32(at+8), base = at+u32(at+20)
      valid(!string && header===28 && u32(at+16)===0 && base>=at+header+4*count && base<end)
      const offsets = at+header
      string = i => {
        valid(i<count)
        const p = base+u32(offsets+i*4), n = u16(p)
        valid(n<32768 && p+4+2*n<=end && u16(p+2+2*n)===0)
        return xml.toString('utf16le',p+2,p+2+2*n)
      }
    } else if (kind === 0x180) {
      valid(!resource && header===8)
      const base = at+8
      resource = i => base+4*i+4<=end ? u32(base+4*i) : 0
    } else if (kind === 0x102) {
      const node = at+header
      valid(string && resource && header===16 && string(u32(node+4))==='manifest')
      valid(u16(node+8)===20 && u16(node+10)===20 && u16(node+12)===3 && node+80===end)
      const out = {}
      for (let p=node+20; p<end; p+=20) {
        const name = u32(p+4), key = string(name), ns = u32(p)
        const type = xml[p+15], data = u32(p+16)
        valid(u16(p+12)===8 && !Object.hasOwn(out,key))
        if (key==='package') {
          valid(ns===0xffffffff && type===3 && resource(name)===0)
        } else {
          valid(string(ns)==='http://schemas.android.com/apk/res/android')
          valid((key==='versionCode' && resource(name)===0x0101021b && type===16) ||
            (key==='versionName' && resource(name)===0x0101021c && type===3))
        }
        out[key] = type===3 ? string(data) : data
      }
      return out
    }
    at = end
  }
  throw Error('В APK не найден манифест.')
}

function readFile(name, max) {
  const meta = fs.lstatSync(name)
  requireThat(meta.isFile() && meta.size>0 && meta.size<=max, 'Проверьте тип и размер файла.')
  const data = fs.readFileSync(name)
  requireThat(data.length===meta.size,'Файл изменился во время проверки.')
  return data
}

export function inspect(filename, version, code) {
  requireThat(typeof version==='string' && semver.test(version) && Number.isInteger(code) &&
    code>0 && code<=0x7fffffff,'Проверьте номер версии и код сборки.')
  const name = 'AVStream-'+version+'.apk'
  requireThat(path.basename(filename)===name,'Ожидается '+name)
  const file = path.resolve(filename)
  const bytes = readFile(file,128*1024*1024)
  const verified = spawnSync(process.execPath,[path.join(import.meta.dirname,'apk.mjs'),'--verify',file],
    {encoding:'utf8',windowsHide:true,timeout:60000})
  requireThat(verified.status===0,'APK не прошёл проверку целостности и подписи.')
  const info = JSON.parse(verified.stdout)
  requireThat(info.scheme==='v2' && info.SHA256Certificate===certificate && info.bytes===bytes.length &&
    bytes.equals(readFile(file,128*1024*1024)), 'Не подтверждены подпись AVStream или стабильность файла.')
  const identity = readIdentity(bytes)
  requireThat(identity.package===packageName && identity.versionName===version && identity.versionCode===code,
    'Имя пакета, версия или код сборки не совпадают с манифестом APK.')
  for (const needle of ['-----BEGIN PRIVATE KEY-----','-----BEGIN RSA PRIVATE KEY-----','-----BEGIN EC PRIVATE KEY-----',
    'C:\\Users\\','/Users/','github_pat_']) {
    requireThat(!bytes.includes(needle),'В APK обнаружены потенциально личные данные. Проверьте содержимое.')
  }
  return {version,code,name,tag:'v'+version,label:'versionCode='+code,sha:sha256(bytes),size:bytes.length,bytes}
}

export function publicText(notes, sourceUrl, repo=repository) {
  const prefix = 'https://github.com/'+repo+'/tree/'
  requireThat(typeof sourceUrl==='string' && sourceUrl.startsWith(prefix) &&
    /^[a-f0-9]{40}$/.test(sourceUrl.slice(prefix.length)),
    'Для публикации нужна ссылка --reviewed-source на проверенные публичные исходники и полный SHA коммита.')
  const clean = notes.trim().replaceAll('\r\n','\n')
  // Deliberately use public plain text, never arbitrary local Markdown or embedded links.
  requireThat(clean.length>=5 && clean.length<=1500 &&
    !/[\p{Cc}\p{Cf}]/u.test(clean.replaceAll('\n','')) &&
    !/[/\\@<>`]|https?:|(?:\d+\.){3}\d+|[-\w]{32,}|(?:gh[pousr]_|github_pat_|BEGIN .*KEY|bearer |password|пароль|токен)/i.test(clean),
    'Проверьте описание. Нужен короткий текст без ссылок, адресов, локальных путей и личных данных.')
  return {body:clean+'\n\nИсходный код '+sourceUrl, commit:sourceUrl.slice(prefix.length)}
}

function gh(args, body, cwd) {
  const child = spawnSync(process.platform==='win32'?'gh.exe':'gh',args,{
    windowsHide:true,timeout:300000,encoding:'utf8',maxBuffer:16*1024*1024,cwd,
    env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1',GH_PAGER:'cat'},
    input:body===undefined?'':JSON.stringify(body)
  })
  requireThat(child.error?.code!=='ENOENT','Установите GitHub CLI и войдите в GitHub.')
  // Never echo raw network diagnostics, account data or local filenames.
  requireThat(child.status===0,'GitHub CLI не подтвердил операцию. Проверьте авторизацию, сеть и права на репозиторий.')
  return child.stdout
}

function github() {
  return {
    api(method, endpoint, body) {
      const flags = body===undefined?[]:['--input','-']
      return JSON.parse(gh(['api','--hostname','github.com','--method',method,endpoint,...flags],body))
    },
    upload(repo, tag, staged, label) {
      // Some Windows temp directories contain '#', the gh label separator.
      gh(['release','upload',tag,'--repo','github.com/'+repo,path.basename(staged)+'#'+label],
        undefined,path.dirname(staged))
    }
  }
}

function newer(version, prior) {
  const a = version.split('.').map(Number), b = prior.split('.').map(Number)
  for (let i=0;i<3;i++) if (a[i]!==b[i]) return a[i]>b[i]
  return false
}

// A draft is intentionally left for inspection on failure. Never delete or overwrite a remote asset.
export function publish(client, repo, release, copy, staged) {
  const {tag,version,code,name,label,sha,size} = release
  const root = 'repos/'+repo
  const get = tail => client.api('GET',root+tail)
  const meta = get('')
  requireThat(meta.full_name===repo && meta.visibility==='public' && !meta.archived && !meta.disabled &&
    meta.permissions?.push!==false,'Нужен доступ на запись в указанный публичный репозиторий.')
  let commit
  try { commit=get('/commits/'+copy.commit) } catch {
    throw Error('Исходники недоступны. В пустом репозитории сначала разместите проверенный код и укажите полный SHA коммита.')
  }
  requireThat(commit.sha===copy.commit,'Не удалось подтвердить коммит с исходниками.')
  function each(path, fn) {
    for(let page=1; page<=100; page++) {
      const list=get(path+'?per_page=100&page='+page)
      requireThat(Array.isArray(list),'GitHub не вернул список версий.')
      list.forEach(fn)
      if(list.length<100) return
    }
    throw Error('Слишком много тегов или выпусков для проверки.')
  }
  function guard(ownId) {
    each('/tags', t=>{
      requireThat(t.name!==tag,'Тег уже существует.')
      if (semver.test(t.name.replace(/^v/,''))) {
        requireThat(newer(version,t.name.replace(/^v/,'')),'Версия должна быть новее уже существующих тегов.')
      }
    })
    each('/releases', r=>{
      if(r.id===ownId && ownId!==undefined) return
      requireThat(r.tag_name!==tag,'Такой выпуск или черновик уже существует.')
      if (r.draft || r.prerelease) return
      const previous = r.tag_name.replace(/^v/,'')
      requireThat(semver.test(previous) && newer(version,previous),'Не удалось подтвердить повышение версии относительно опубликованных выпусков.')
      const assets = r.assets.filter(a=>a.name==='AVStream-'+previous+'.apk')
      const old = assets.length===1 && /^versionCode=([1-9]\d*)$/.exec(assets[0].label)
      requireThat(old && code>Number(old[1]),'Не подтверждено повышение versionCode относительно опубликованной сборки.')
    })
  }
  guard()
  const title='AVStream '+version
  const draft=client.api('POST',root+'/releases',{draft:true,prerelease:false,tag_name:tag,
    name:title,body:copy.body,target_commitish:copy.commit})
  const matches = r=>r.id===draft.id && r.tag_name===tag && r.name===title &&
    r.body?.replaceAll('\r\n','\n')===copy.body && r.prerelease===false
  const assetOK = r=>r.assets.length===1 && r.assets[0].name===name &&
    r.assets[0].label===label && r.assets[0].size===size &&
    r.assets[0].state==='uploaded' && r.assets[0].digest==='sha256:'+sha
  requireThat(Number.isSafeInteger(draft.id) && draft.id>0 && draft.draft && matches(draft) &&
    draft.target_commitish===copy.commit && !draft.assets.length, 'Проверьте черновик в GitHub. Загрузка отменена.')
  const endpoint='/releases/'+draft.id
  try {
    client.upload(repo,tag,staged,label)
    guard(draft.id)
    const ready=get(endpoint)
    requireThat(matches(ready) && ready.draft && ready.target_commitish===copy.commit && assetOK(ready),
      'Проверьте хеш, размер, имя и код сборки в черновике. Публикация отменена.')
    const result=client.api('PATCH',root+endpoint,{draft:false,make_latest:'true'})
    requireThat(matches(result) && !result.draft,'GitHub не подтвердил публикацию.')
    const latest=get('/releases/latest')
    requireThat(matches(latest) && !latest.draft && assetOK(latest),'Проверьте отметку Latest и данные опубликованного APK.')
    return 'https://github.com/'+repo+'/releases/tag/'+tag
  } catch (error) {
    throw Error(error.message+' Проверьте состояние выпуска '+tag+' в GitHub перед повторной попыткой.')
  }
}

export function main(argv) {
  const opts = parseArgs({args:argv, options:{
    apk:{type:'string'},code:{type:'string'},version:{type:'string'},notes:{type:'string'},
    'reviewed-source':{type:'string'},repo:{type:'string',default:repository},
    publish:{type:'boolean'},help:{type:'boolean'}
  }}).values
  if (opts.help) {console.log(usage);return}
  requireThat(opts.apk && /^[1-9]\d{0,9}$/.test(opts.code),usage)
  requireThat(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(opts.repo),'Неверный репозиторий.')
  const r=inspect(opts.apk,opts.version,Number(opts.code))
  console.log(r.name+' · '+r.label+' · SHA-256 '+r.sha)
  let copy
  if (opts.notes || opts['reviewed-source'] || opts.publish) {
    requireThat(opts.notes,usage)
    const notes=new TextDecoder('utf-8',{fatal:true}).decode(readFile(opts.notes,8192))
    copy=publicText(notes,opts['reviewed-source'],opts.repo)
  }
  if (!opts.publish) {console.log('Локальная проверка пройдена. Публикация не запускалась.');return}
  // Upload exactly the bytes checked by apk.mjs, never a later build with the same filename.
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'av-public-'))
  const staged=path.join(dir,r.name)
  try {
    fs.writeFileSync(staged,r.bytes,{flag:'wx',mode:0o600})
    requireThat(inspect(staged,r.version,r.code).sha===r.sha, 'Файл изменился перед загрузкой.')
    console.log(publish(github(),opts.repo,r,copy,staged))
  } finally {
    fs.rmSync(staged,{force:true})
    fs.rmdirSync(dir)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])) {
  try {main(process.argv.slice(2))}
  catch (e) {console.error('Остановка. '+e.message);process.exitCode=1}
}

