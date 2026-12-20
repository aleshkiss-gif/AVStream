// Node 22.2+ standalone Android APK v2 packager for precompiled Android files.
// Run: node apk.mjs <staging-directory> <output.apk>
// Unsigned: node apk.mjs --unsigned <staging-directory> <output.apk>
// Test: node apk.mjs --verify <output.apk>
// The private signing identity under private/ must never be published.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {crc32} from 'node:zlib';
import {createHash, createPrivateKey, createPublicKey, sign, verify, X509Certificate} from 'node:crypto';

// Only the original Windows signer may create an update. Never create or modify any keys.
const expectedSigner='13:14:5A:23:F0:37:8C:1A:B5:7E:9B:D4:B8:AA:36:CC:8B:4F:9A:AA:82:A6:86:8E:0F:53:FE:3A:9F:C1:08:90';
const cat = (...args) => Buffer.concat(args);
const u16 = n => {const b=Buffer.alloc(2); b.writeUInt16LE(n); return b};
const u32 = n => {const b=Buffer.alloc(4); b.writeUInt32LE(n); return b};
const u64 = n => {const b=Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b};
const lp = b => cat(u32(b.length),b);
const magic = Buffer.from('APK Sig Block 42');
const v2 = 0x7109871a, algorithm = 0x0103; // RSASSA-PKCS1-v1_5 with SHA-256

function getIdentity() {
  const vault=process.env.AV_SIGNING_DIR;
  assert(vault && path.isAbsolute(vault),'Missing AV_SIGNING_DIR');
  const cert=new X509Certificate(fs.readFileSync(path.join(vault,'avstream-signing.cer')));
  assert.equal(cert.fingerprint256,expectedSigner,'The certificate does not match the installed AVStream');
  const key=createPrivateKey(fs.readFileSync(path.join(vault,'avstream-signing.pem')));
  assert(cert.checkPrivateKey(key) && cert.verify(cert.publicKey),'Signing identity mismatch');
  return {key,cert};
}

function list(root, prefix='') {
  const items = [];
  for (const f of fs.readdirSync(path.join(root,prefix),{withFileTypes:true})) {
    const name=prefix+f.name;
    assert(!f.isSymbolicLink() && f.name!=='private' && !f.name.startsWith('.'),
           'Unexpected private or hidden file or symlink: '+name);
    if(f.isDirectory()) items.push(...list(root,name+'/'));
    else {
      assert(f.isFile() && !/\.(?:pem|pfx|pk8|keystore|jks|key|p12|apk)$/i.test(name),
             'Unexpected file: '+name);
      items.push(name);
    }
  }
  return items.sort();
}
function zipSections(root) {
  const names=list(root);
  assert(names.length<65535 && names.includes('classes.dex') && names.includes('AndroidManifest.xml'),
         'APK staging directory must contain AndroidManifest.xml and classes.dex');
  const entries=[], central=[];
  let off=0;
  for(const name of names) {
    const file=Buffer.from(name,'utf8');
    const data=fs.readFileSync(path.join(root,name));
    const align=name.endsWith('.so') ? 16384 : 4;
    const gap=(align-(off+30+file.length+6)%align)%align;
    const extra=cat(u16(0xd935),u16(gap+2),u16(align),Buffer.alloc(gap));
    // UTF-8 filenames, store method, fixed DOS timestamp (2024-01-01).
    const info=cat(u16(20),u16(0x800),u16(0),u16(0),u16(0x5821),
                   u32(crc32(data)),u32(data.length),u32(data.length),u16(file.length));
    const local=cat(u32(0x04034b50),info,u16(extra.length),file,extra);
    assert.equal((off+local.length)%align,0);
    entries.push(local,data);
    central.push(cat(u32(0x02014b50),u16(20),info,Buffer.alloc(12),u32(off),file));
    off+=local.length+data.length;
  }
  const cd=cat(...central);
  const eocd=cat(u32(0x06054b50),u32(0),u16(names.length),u16(names.length),
                 u32(cd.length),u32(off),u16(0));
  return [cat(...entries),cd,eocd];
}

function digest(...sections) {
  const chunks=[];
  const oneMiB=1048576;
  for(const data of sections){
    for(let i=0;i<data.length;i+=oneMiB){
      const chunk=data.subarray(i,i+oneMiB);
      chunks.push(createHash('sha256').update(Buffer.from([0xa5])).update(u32(chunk.length))
                  .update(chunk).digest());
    }
  }
  return createHash('sha256').update(Buffer.from([0x5a])).update(u32(chunks.length))
         .update(cat(...chunks)).digest();
}
function pack(staging) {
  const [files,cd,eocd]=zipSections(path.resolve(staging));
  const {key,cert}=getIdentity();
  const record=b => lp(lp(cat(u32(algorithm),lp(b))));
  const signedData=cat(record(digest(files,cd,eocd)),lp(lp(cert.raw)),lp(Buffer.alloc(0)));
  const sig=sign('sha256',signedData,key);
  const pub=cert.publicKey.export({type:'spki',format:'der'});
  const signer=cat(lp(signedData),record(sig),lp(pub));
  const pair=cat(u32(v2),lp(lp(signer)));
  const size=u64(8+pair.length+24);
  const block=cat(size,u64(pair.length),pair,size,magic);
  eocd.writeUInt32LE(files.length+block.length,16);
  return cat(files,block,cd,eocd);
}

// Reparse and verify the single-signer, single-algorithm layout emitted above.
function cursor(b) {
  let at=0;
  function read(n) {
    assert(n>=0 && at+n<=b.length);
    const res=b.subarray(at,at+n); at+=n; return res;
  }
  const int=()=>read(4).readUInt32LE();
  const next=()=>read(int());
  const finish=()=>assert.equal(at,b.length,'Unexpected trailing bytes');
  const only=()=>{const r=next();finish();return r};
  return {read,int,next,finish,only};
}
function check(apk) {
  const eocd=Buffer.from(apk.subarray(-22));
  assert.equal(eocd.readUInt32LE(),0x06054b50);
  const cdPos=eocd.readUInt32LE(16);
  const cd=apk.subarray(cdPos,-22);
  assert.equal(cd.length,eocd.readUInt32LE(12));
  assert(apk.subarray(cdPos-16,cdPos).equals(magic));
  const size=Number(apk.readBigUInt64LE(cdPos-24));
  const start=cdPos-size-8;
  assert.equal(Number(apk.readBigUInt64LE(start)),size);
  assert.equal(Number(apk.readBigUInt64LE(start+8)),size-32);
  const pair=cursor(apk.subarray(start+16,cdPos-24));
  assert.equal(pair.int(),v2);
  const signer=cursor(cursor(pair.only()).only());
  const signedData=signer.next();
  function readRecord(b) {
    const rec=cursor(cursor(b).only());
    assert.equal(rec.int(),algorithm); return rec.only();
  }
  const sig=readRecord(signer.next());
  const pub=signer.only();
  const data=cursor(signedData);
  const expected=readRecord(data.next());
  const cert=new X509Certificate(cursor(data.next()).only());
  assert.equal(data.only().length,0);
  assert(cert.publicKey.export({format:'der',type:'spki'}).equals(pub));
  assert(cert.verify(cert.publicKey) && verify('sha256',signedData,cert.publicKey,sig));
  eocd.writeUInt32LE(start,16);
  assert(digest(apk.subarray(0,start),cd,eocd).equals(expected),'APK digest differs');
  const count=checkEntries(apk,cd,eocd);
  return {bytes:apk.length,files:count,scheme:'v2',SHA256Certificate:cert.fingerprint256};
}

function checkEntries(apk,cd,eocd) {
  let offset=0;
  const count=eocd.readUInt16LE(10);
  for(let n=0;n<count;n++){
    assert.equal(cd.readUInt32LE(offset),0x02014b50);
    const nameLen=cd.readUInt16LE(offset+28);
    const name=cd.toString('utf8',offset+46,offset+46+nameLen);
    const pos=cd.readUInt32LE(offset+42);
    assert.equal(apk.readUInt32LE(pos),0x04034b50);
    const dataPos=pos+30+nameLen+apk.readUInt16LE(pos+28);
    const payload=apk.subarray(dataPos,dataPos+cd.readUInt32LE(offset+20));
    assert.equal(dataPos%(name.endsWith('.so')?16384:4),0);
    assert.equal(crc32(payload),cd.readUInt32LE(offset+16));
    offset+=46+nameLen;
  }
  assert.equal(offset,cd.length);
  return count;
}

const args=process.argv.slice(2);
const unsigned=args[0]==='--unsigned';
if(unsigned) args.shift();
const [src,dest]=args;
assert(args.length===2 && src && dest && !(unsigned && src==='--verify'),
       'node apk.mjs [--unsigned] <input-dir> <output.apk> or node apk.mjs --verify <output.apk>');
if(unsigned) {
  const [files,cd,eocd]=zipSections(path.resolve(src));
  eocd.writeUInt32LE(files.length,16);
  const output=cat(files,cd,eocd);
  const count=checkEntries(output,cd,eocd);
  fs.writeFileSync(dest,output,{flag:'wx'});
  console.log(JSON.stringify({bytes:output.length,files:count,scheme:'unsigned'}));
} else {
  if(src!=='--verify') {
    const output=pack(src);
    assert.equal(check(output).SHA256Certificate,expectedSigner);
    fs.writeFileSync(dest,output,{flag:'wx'});
  }
  console.log(JSON.stringify(check(fs.readFileSync(dest))));
}
