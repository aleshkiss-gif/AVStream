// Node.js 22.2+ • Local APK build. See core-build.md for the Android toolchain.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const root = import.meta.dirname
const version = '1.8.2'
const code = '22'
const releaseHash = '9c588a498a8315fa909161fc993b11bc77e2a32fe6ad879ace581269abd7fcd6'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

function readCore(custom) {
  const file = custom ? path.resolve(custom) : path.join(root, 'core182-arm64')
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
    throw Error('Ядро не найдено. Соберите core182-arm64 по инструкции в core-build.md.')
  const bytes = fs.readFileSync(file)
  // Android uses a little-endian 64-bit AArch64 position-independent executable.
  if (bytes.length < 64 || bytes.toString('hex', 0, 7) !== '7f454c46020101' ||
      bytes.readUInt16LE(16) !== 3 || bytes.readUInt16LE(18) !== 183)
    throw Error('Ожидается исполняемый файл ELF64 PIE для Android arm64.')
  const hash = sha256(bytes)
  console.log('SHA-256 ядра', hash)
  if (!custom && hash !== releaseHash)
    throw Error('Ядро отличается от релизного. Проверьте исходники и параметры сборки. Для своей сборки укажите --core <файл>.')
  return bytes
}

function signingDirectory() {
  const value = process.env.AV_SIGNING_DIR
  if (!value || !path.isAbsolute(value))
    throw Error('Для --signed нужен абсолютный путь AV_SIGNING_DIR вне проекта.')
  const dir = fs.realpathSync(value)
  const rel = path.relative(fs.realpathSync(root), dir)
  if (!fs.statSync(dir).isDirectory() ||
      !(path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)))
    throw Error('Укажите отдельный каталог подписи вне проекта.')
  return dir
}

function main() {
  const { values } = parseArgs({ options: {
    signed: { type: 'boolean' }, unsigned: { type: 'boolean' },
    core: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' }
  } })
  if (values.help) {
    console.log('node build.mjs [--unsigned [--core <файл>] | --signed] [--out <новый.apk>]')
    return
  }
  if (values.signed && (values.unsigned || values.core !== undefined))
    throw Error('Режим --signed допускает только релизное ядро и несовместим с --unsigned или --core.')
  if (values.core === '' || values.out === '') throw Error('Укажите непустой путь к файлу.')
  const vault = values.signed ? signingDirectory() : undefined
  const name = 'AVStream-' + version + (values.signed ? '' : '-unsigned') + '.apk'
  const out = values.out ? path.resolve(values.out) : path.join(root, 'dist', name)
  if (!out.toLowerCase().endsWith('.apk')) throw Error('Имя выходного файла должно оканчиваться на .apk.')
  if (fs.lstatSync(out, { throwIfNoEntry: false })) throw Error('Файл уже существует. Задайте другое имя через --out.')

  const env = { ...process.env, AV_VERSION_NAME: version, AV_VERSION_CODE: code }
  delete env.AV_SIGNING_DIR
  function run(script, ...args) {
    const sign = script === 'apk.mjs' && vault && args[0] !== '--verify'
    execFileSync(process.execPath, [path.join(root, script), ...args], {
      cwd: root, windowsHide: true, stdio: 'inherit',
      env: sign ? { ...env, AV_SIGNING_DIR: vault } : env
    })
  }

  const core = readCore(values.core)
  const arm = fs.readFileSync(path.join(root, 'core182-armv7'))
  if (arm.toString('hex',0,7) !== '7f454c46010101' || arm.readUInt16LE(16) !== 3 ||
      arm.readUInt16LE(18) !== 40 || sha256(arm) !== '1c246e0fca4d8fa536e74087dc00f45d36ba54f01f96288e8dc55ae6bc70b255')
    throw Error('Unexpected ARMv7 core')
  for (const test of ['magnet', 'files', 'external', 'cinema']) run(test + '-test.mjs')
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'avstream-'))
  try {
    const stage = path.join(temp, 'stage')
    const lib = path.join(stage, 'lib', 'arm64-v8a')
    const apk = path.join(temp, name)
    fs.mkdirSync(lib, { recursive: true })
    const lib32 = path.join(stage, 'lib', 'armeabi-v7a')
    fs.mkdirSync(lib32, {recursive:true})
    fs.writeFileSync(path.join(lib32, 'libtorrserver.so'), arm, {flag:'wx'})
    fs.writeFileSync(path.join(lib, 'libtorrserver.so'), core, { flag: 'wx' })
    run('app.mjs', stage)
    run('manifest.mjs', stage)
    run('java-build.mjs', stage)
    if (values.signed) {
      run('apk.mjs', stage, apk)
      run('apk.mjs', '--verify', apk)
    } else {
      run('apk.mjs', '--unsigned', stage, apk)
    }
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.copyFileSync(apk, out, fs.constants.COPYFILE_EXCL)
    console.log('APK', out)
    console.log('SHA-256 APK', sha256(fs.readFileSync(out)))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
