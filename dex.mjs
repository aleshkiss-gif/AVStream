// A small two-pass DEX 035 writer for AVStream. Offsets in try blocks are
// absolute 16-bit instruction positions within a method. All other offsets
// except handler_off are byte positions relative to the beginning of the file.
import { createHash } from 'node:crypto';

function assert(ok, message) {
  if (!ok) throw new Error('DEX: ' + message);
}
function le16(x) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(x);
  return b;
}
function le32(x) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(x);
  return b;
}
function uleb(x) {
  assert(Number.isSafeInteger(x) && x >= 0 && x <= 0xffffffff, 'invalid unsigned value ' + x);
  const bytes = [];
  do {
    const v = x & 127;
    x >>>= 7;
    bytes.push(v | (x ? 128 : 0));
  } while (x);
  return Buffer.from(bytes);
}
function sleb(x) {
  const bytes = [];
  for (;;) {
    const v = x & 127;
    x >>= 7;
    const last = x === ((v & 64) ? -1 : 0);
    bytes.push(v | (last ? 0 : 128));
    if (last) return Buffer.from(bytes);
  }
}
function stringData(s) {
  // Modified UTF-8 represents supplementary characters as two surrogate
  // code units, and uses the two-byte form for U+0000.
  const bytes = [];
  for (let i=0; i<s.length; ++i) {
    const c = s.charCodeAt(i);
    if (c > 0 && c < 128) bytes.push(c);
    else if (c < 2048) bytes.push(192 | (c>>6), 128 | (c & 63));
    else bytes.push(224 | (c>>12), 128 | ((c>>6) & 63), 128 | (c & 63));
  }
  bytes.push(0);
  return Buffer.concat([uleb(s.length), Buffer.from(bytes)]);
}
function adler32(b) {
  let a = 1, s = 0;
  for (const x of b) {
    a = (a+x) % 65521;
    s = (s+a) % 65521;
  }
  return ((s<<16)|a) >>> 0;
}
const compareText = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const shortType = t => t[0] === 'L' || t[0] === '[' ? 'L' : t;
const argWords = a => a.reduce((n,t)=>n+(t==='J'||t==='D'?2:1), 0);
const key = JSON.stringify;

export function build(classes, pools = undefined) {
  let frozen = false;
  function pool() {
    const entries = new Map();
    const rows = [];
    return {
      rows,
      get(k, data) {
        let entry = entries.get(k);
        if (!entry) {
          assert(!frozen, 'new reference on second pass ' + k);
          entry = { ...data, id:rows.length };
          entries.set(k, entry);
          rows.push(entry);
        }
        return entry.id;
      },
      sort(cmp) {
        rows.sort(cmp);
        rows.forEach((v,i)=>{v.id=i;});
        assert(rows.length <= 65535, 'reference pool too large');
      }
    };
  }
  const strings=pool(), types=pool(), protos=pool(), fields=pool(), methods=pool();
  function str(s) {
    assert(typeof s === 'string', 'not a string ' + s);
    return strings.get(s, {s});
  }
  function type(t) {
    assert(typeof t === 'string' && t.length > 0, 'missing type ' + t);
    str(t);
    return types.get(t, {t});
  }
  function proto(ret,args=[]) {
    type(ret);
    args.forEach(type);
    const shorty = [ret,...args].map(shortType).join('');
    str(shorty);
    return protos.get(key([ret,args]), {ret,args:[...args],shorty});
  }
  function field(owner,name,t) {
    type(owner); str(name); type(t);
    return fields.get(key([owner,name,t]), {owner,name,t});
  }
  function method(owner,name,ret,args=[]) {
    type(owner); str(name); proto(ret,args);
    return methods.get(key([owner,name,ret,args]), {owner,name,ret,args:[...args]});
  }
  const api = {str,type,field,method};
  const defs = classes.map(c=>({
    ...c, super:c.super ?? 'Ljava/lang/Object;', interfaces:[...(c.interfaces||[])],
    fields:(c.fields||[]).map(f=>({...f})),
    methods:(c.methods||[]).map(m=>({args:[],...m}))
  }));
  for (const c of defs) {
    type(c.type);
    type(c.super);
    c.interfaces.forEach(type);
    for (const f of c.fields) field(c.type,f.name,f.type);
    for (const m of c.methods) {
      method(c.type,m.name,m.ret,m.args);
      if (m.code) {
        const code = m.code(api);
        for (const t of code.tries || []) if (t.type) type(t.type);
      }
    }
  }
  frozen = true;
  strings.sort((a,b)=>compareText(a.s,b.s));
  types.sort((a,b)=>str(a.t)-str(b.t));
  protos.sort((a,b)=>{
    const d = type(a.ret)-type(b.ret);
    if (d) return d;
    for (let i=0; i<Math.min(a.args.length,b.args.length); ++i) {
      const e = type(a.args[i])-type(b.args[i]);
      if (e) return e;
    }
    return a.args.length-b.args.length;
  });
  const cmpMember = (a,b)=>type(a.owner)-type(b.owner)||str(a.name)-str(b.name);
  fields.sort((a,b)=>cmpMember(a,b)||type(a.t)-type(b.t));
  methods.sort((a,b)=>cmpMember(a,b)||proto(a.ret,a.args)-proto(b.ret,b.args));

  const byName = new Map(defs.map(c=>[c.type,c]));
  assert(byName.size === defs.length, 'duplicate class definition');
  const ordered = [], seen = new Set(), pending = new Set();
  function visit(c) {
    if (!c || seen.has(c)) return;
    assert(!pending.has(c),'circular inheritance ' + c.type);
    pending.add(c);
    for (const name of [c.super,...c.interfaces]) visit(byName.get(name));
    pending.delete(c);
    ordered.push(c);
    seen.add(c);
  }
  for (const c of defs.sort((a,b)=>type(a.type)-type(b.type))) visit(c);
  for (const c of ordered) {
    c.interfaces.sort((a,b)=>type(a)-type(b));
    for (const f of c.fields) f.id=field(c.type,f.name,f.type);
    for (const m of c.methods) m.id=method(c.type,m.name,m.ret,m.args);
    for (const members of [c.fields,c.methods]) {
      members.sort((a,b)=>a.id-b.id);
      assert(new Set(members.map(m=>m.id)).size === members.length, 'duplicate member in '+c.type);
    }
  }

  const sections = [[0,1,0]];
  let pos=0x70;
  const addSection = (kind,count,offset=pos)=>{
    if (count) sections.push([kind,count,offset]);
  };
  const ids = [
    [strings.rows,4], [types.rows,4], [protos.rows,12],
    [fields.rows,8], [methods.rows,8], [ordered,32]
  ];
  const offsets = ids.map(([rows,size],i)=>{
    const off=rows.length ? pos : 0;
    addSection(i+1,rows.length);
    pos+=size*rows.length;
    return off;
  });
  const dataOffset=pos;
  const chunks=[];
  function emit(...buffers) {
    for (const b of buffers) { chunks.push(b); pos+=b.length; }
  }
  function align4() { if (pos&3) emit(Buffer.alloc(4-(pos&3))); }
  addSection(0x2002,strings.rows.length);
  for (const v of strings.rows) {
    v.offset=pos;
    emit(stringData(v.s));
  }
  const lists=new Map();
  for (const list of [...protos.rows.map(p=>p.args),...ordered.map(c=>c.interfaces)]) {
    if (list.length) lists.set(key(list),list);
  }
  align4();
  addSection(0x1001,lists.size);
  const listOffsets=new Map();
  for (const [k,list] of lists) {
    align4(); listOffsets.set(k,pos);
    emit(le32(list.length),...list.map(t=>le16(type(t))));
  }
  function listOffset(a) { return a.length ? listOffsets.get(key(a)) : 0; }
  const concrete=ordered.flatMap(c=>c.methods).filter(m=>m.code);
  align4();
  addSection(0x2001,concrete.length);
  for (const m of concrete) {
    align4(); m.offset=pos;
    const {words,tries=[]}=m.code(api);
    const ins=argWords(m.args)+((m.access&8)?0:1);
    assert(m.ins===undefined||m.ins===ins, m.name+': ins expected '+ins+', got '+m.ins);
    assert(m.regs>=ins && m.regs<=65535, m.name+': invalid register count');
    const ranges=[];
    for (const t of [...tries].sort((a,b)=>a.start-b.start||a.end-b.end)) {
      assert(t.start>=0 && t.start<t.end && t.end<=words.length && t.end-t.start<=65535 &&
             t.handler>=0 && t.handler<words.length, m.name+': invalid catch range');
      const prior=ranges.at(-1);
      if (prior && prior.start===t.start && prior.end===t.end) prior.catches.push(t);
      else {
        assert(!prior||prior.end<=t.start,m.name+': overlapping catch ranges');
        ranges.push({start:t.start,end:t.end,catches:[t]});
      }
    }
    emit(le16(m.regs),le16(ins),le16(m.outs||0),le16(ranges.length),le32(0),le32(words.length));
    const insns=Buffer.alloc(words.length*2);
    for (let i=0; i<words.length; ++i) {
      const n=words[i];
      assert(Number.isInteger(n) && n>=-32768 && n<=65535,m.name+': invalid word at '+i+' '+n);
      insns.writeUInt16LE(n&65535,2*i);
    }
    emit(insns);
    if (!ranges.length) continue;
    align4();
    const handlers=[uleb(ranges.length)];
    let relative=handlers[0].length;
    for (const r of ranges) {
      assert(relative<=65535,'catch table too large');
      emit(le32(r.start),le16(r.end-r.start),le16(relative));
      const typed=r.catches.filter(t=>t.type), fallback=r.catches.filter(t=>!t.type);
      assert(fallback.length<=1,m.name+': multiple catch-all entries');
      const block=[sleb(fallback.length ? -typed.length : typed.length)];
      for (const t of typed) block.push(uleb(type(t.type)),uleb(t.handler));
      if (fallback.length) block.push(uleb(fallback[0].handler));
      const h=Buffer.concat(block);
      handlers.push(h); relative+=h.length;
    }
    emit(...handlers);
  }
  const withData=ordered.filter(c=>c.fields.length||c.methods.length);
  addSection(0x2000,withData.length);
  for (const c of withData) {
    c.data=pos;
    const direct=m=>!!(m.access & 0x1000a);
    const groups=[
      c.fields.filter(f=>f.access&8), c.fields.filter(f=>!(f.access&8)),
      c.methods.filter(direct), c.methods.filter(m=>!direct(m))
    ];
    emit(...groups.map(a=>uleb(a.length)));
    groups.forEach((members,i)=>{
      let prev=0;
      for (const m of members) {
        emit(uleb(m.id-prev),uleb(m.access));
        if (i>=2) emit(uleb(m.offset||0));
        prev=m.id;
      }
    });
  }
  align4();
  const mapOffset=pos;
  addSection(0x1000,1);
  emit(le32(sections.length));
  for (const [kind,count,offset] of sections) emit(le16(kind),le16(0),le32(count),le32(offset));
  const head=Buffer.alloc(dataOffset);
  head.write('dex\n035\0',0,'ascii');
  const write=(off,...values)=>values.forEach((v,i)=>head.writeUInt32LE(v,off+4*i));
  write(32,pos,0x70,0x12345678,0,0,mapOffset);
  ids.forEach(([rows],i)=>write(56+8*i,rows.length,offsets[i]));
  write(104,pos-dataOffset,dataOffset);
  for (const v of strings.rows) write(offsets[0]+4*v.id,v.offset);
  for (const v of types.rows) write(offsets[1]+4*v.id,str(v.t));
  for (const p of protos.rows) write(offsets[2]+12*p.id,str(p.shorty),type(p.ret),listOffset(p.args));
  for (const f of fields.rows) write(offsets[3]+8*f.id,type(f.owner)+65536*type(f.t),str(f.name));
  for (const m of methods.rows) write(offsets[4]+8*m.id,type(m.owner)+65536*proto(m.ret,m.args),str(m.name));
  ordered.forEach((c,i)=>write(offsets[5]+32*i,type(c.type),c.access??1,type(c.super),
    listOffset(c.interfaces),0xffffffff,0,c.data||0,0));
  const result=Buffer.concat([head,...chunks]);
  assert(result.length===pos,'file length mismatch');
  createHash('sha1').update(result.subarray(32)).digest().copy(result,12);
  result.writeUInt32LE(adler32(result.subarray(12)),8);
  return result;
}
