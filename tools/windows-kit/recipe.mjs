// Fixed qualification inputs and pure recipe verification. No fetch, spawn or app launch.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
export const pins = Object.freeze({
  node: { version:'22.23.5', url:'https://nodejs.org/dist/v22.23.5/node-v22.23.5-win-x64.zip', sha256:'4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3' },
  pg: { version:'17.12-2', url:'https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip', sha256:'520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91' },
  prismaVersion:'5.22.0', engineCommit:'605197351a3c8bdd595af2d2a9bc3025bca48ea2',
  engines: [
    { name:'schema-engine.exe', sha256:'a7d949e16cc5937aa77d67888c8993118ef16c764e536e9ed7c17cfe61bb65ad', gzipSha256:'cfdcce35f151ea8e57772f07fd909b6118389119b76e51ab1105ef86f955048b' },
    { name:'query_engine.dll.node', sha256:'7d58cada77c5833e57d2ab4ad61ea2948247b2caa8575066b2fe3bc7e4ea4e5a', gzipSha256:'b72732897f7fb1d24ea9d26cb254b78b10d4257eaeb27f04d9fb82d20addc5d5' }
  ]
});
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export class RecipeError extends Error { constructor(code) { super(code); this.name='RecipeError'; this.code=code; } }
const need = (condition, code) => { if(!condition) throw new RecipeError(code); };
export function safeName(name) {
  need(typeof name==='string' && name.length>0 && name.length<=240,'name');
  need(name.normalize('NFC')===name,'unicode-normalization');
  need(!/[\\:\x00-\x1f<>"|?*]/.test(name),'name');
  need(name.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!/[ .]$/.test(p)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)),'name');
  return name;
}
export function checkNames(names) {
  const seen=new Map(),files=new Set();
  for(const name of names) {
    safeName(name);need(!files.has(name),'duplicate');files.add(name);
    const parts=name.split('/');
    for(let i=1;i<=parts.length;i++) { const part=parts.slice(0,i).join('/'),key=part.toLowerCase();need(!seen.has(key)||seen.get(key)===part,'collision');seen.set(key,part); }
  }
}
export function destinationPaths(root,names) {
  need(typeof root==='string'&&/^[A-Za-z]:\\/.test(root)&&!root.includes('..')&&!/[\x00-\x1f]/.test(root),'destination');
  const rootParts=root.slice(3).replace(/\\$/,'').split('\\').filter(Boolean);for(const part of rootParts)safeName(part);
  checkNames(names);
  return names.map(name=>{ const full=root.replace(/\\$/,'')+'\\'+name.replaceAll('/','\\');need(full.length<=240,'path-length');return full; });
}
function matches(values,target) { return !values || (Array.isArray(values)&&!values.includes('!'+target)&&(values.filter(v=>!v.startsWith('!')).length===0||values.includes(target))); }
function parentPackage(p) { const i=p.lastIndexOf('/node_modules/'); return i<0?'':p.slice(0,i); }
export function lockRecipe(lock) {
  need(lock?.lockfileVersion===3&&lock.packages?.[''],'lock');
  const packages=lock.packages, selected=new Set(),tools=new Set(), skipped=new Set();
  function allowed(p) { return matches(p.os,'win32')&&matches(p.cpu,'x64'); }
  function resolveEdge(from,name) {
    need(/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name),'dependency-name');
    let at=from;
    while(true) { const key=(at?at+'/':'')+'node_modules/'+name;if(packages[key])return key;if(!at)break;at=parentPackage(at); }
    throw new RecipeError('unresolved-edge');
  }
  function walk(key,set,optional=false) {
    const p=packages[key];need(p&&!p.link,'lock-entry');
    if(!allowed(p)){need(optional,'platform-required');skipped.add(key);return;}
    if(set.has(key))return;
    safeName(key);need(key.startsWith('node_modules/'),'placement');
    const packageName=key.slice(key.lastIndexOf('node_modules/')+13),baseName=packageName.split('/').at(-1);
    need(typeof p.resolved==='string'&&p.resolved==='https://registry.npmjs.org/'+packageName+'/-/'+baseName+'-'+p.version+'.tgz','registry');
    need(/^sha512-[A-Za-z0-9+/]+=*$/.test(p.integrity),'integrity');set.add(key);
    for(const name of Object.keys(p.dependencies||{}).sort())walk(resolveEdge(key,name),set,Object.hasOwn(p.optionalDependencies||{},name));
    for(const name of Object.keys(p.optionalDependencies||{}).sort())if(!Object.hasOwn(p.dependencies||{},name))walk(resolveEdge(key,name),set,true);
  }
  for(const name of Object.keys(packages[''].dependencies||{}).sort())walk(resolveEdge('',name),selected);
  walk(resolveEdge('','prisma'),tools);
  need(packages['node_modules/prisma'].version===pins.prismaVersion&&packages['node_modules/@prisma/client'].version===pins.prismaVersion,'prisma-version');
  need(packages['node_modules/@prisma/engines-version'].version.endsWith('.'+pins.engineCommit),'engine-version');
  const section=set=>[...set].sort().map(key=>({path:key,version:packages[key].version,resolved:packages[key].resolved,integrity:packages[key].integrity,installScript:packages[key].hasInstallScript===true}));
  return {target:'win32-x64',clientGeneration:'Windows only, unchanged schema, separately accepted run',production:section(selected),initOnly:section(tools),skipped:[...skipped].sort(),distribution:'blocked'};
}
export function verifyIntegrity(bytes,integrity) {
  need(Buffer.isBuffer(bytes),'bytes');need(typeof integrity==='string'&&/^sha512-[A-Za-z0-9+/]+=*$/.test(integrity),'integrity');
  need(createHash('sha512').update(bytes).digest('base64')===integrity.slice(7),'integrity-mismatch');
}
export function verifyEngine(name,raw,gzip,publishedChecksum) {
  const pin=pins.engines.find(x=>x.name===name);need(pin,'engine-name');
  need(typeof publishedChecksum==='string'&&publishedChecksum===pin.sha256+' ./windows/'+name+'\n','published-checksum');
  need(publishedChecksum.slice(0,64)===pin.sha256,'published-pin-mismatch');
  need(digest(raw)===pin.sha256&&digest(gzip)===pin.gzipSha256,'engine-bytes');
  need(gunzipSync(gzip,{maxOutputLength:128*1024*1024}).equals(raw),'engine-gzip');
  return {name,sha256:pin.sha256,gzipSha256:pin.gzipSha256,publishedMatches:true};
}
export function verifyArchive(kind,bytes) { const pin=pins[kind];need(kind==='node'||kind==='pg','archive-kind');need(digest(bytes)===pin.sha256,'archive-bytes');return {kind,sha256:pin.sha256,verified:true}; }
const utf8=new TextDecoder('utf-8',{fatal:true});
function decode(b){try{return utf8.decode(b);}catch{throw new RecipeError('utf8');}}
function tarText(b){const zero=b.indexOf(0);return decode(zero<0?b:b.subarray(0,zero));}
const legacyException=Object.freeze({name:'buffer-equal-constant-time',version:'1.0.1',integrity:'sha512-zRpUiDwd/xk6ADqPMATG8vc9VPrkck7T07OIx0gnjmJAnHnTVXNQG3vfvWNuiZIkwu9KrKdA1iJKfsfTVxE6NA=='});
function paxRecords(data,legacy=false) {
  need(Buffer.isBuffer(data)&&data.length>0&&data.length<=4096,'pax-size');const keys=new Set(),records={};let off=0;
  while(off<data.length) {
    const space=data.indexOf(32,off);need(space>off&&space-off<=5,'pax-length');const digits=data.subarray(off,space).toString('ascii');
    need(/^[1-9][0-9]*$/.test(digits),'pax-length');const length=Number(digits),end=off+length;need(length>space-off+3&&end<=data.length&&data[end-1]===10,'pax-length');
    const body=decode(data.subarray(space+1,end-1)),equal=body.indexOf('=');need(equal>0,'pax-record');const key=body.slice(0,equal),value=body.slice(equal+1);
    need(!keys.has(key),'pax-duplicate');keys.add(key);
    records[key]=value;
    if(legacy&&key==='path')safeName(value);
    else if(legacy&&['size','uid','gid','SCHILY.dev','SCHILY.ino','SCHILY.nlink'].includes(key))need(/^[0-9]+$/.test(value)&&Number.isSafeInteger(Number(value)),'pax-number');
    else if(['mtime','atime','ctime'].includes(key))need(/^-?[0-9]+(?:\.[0-9]+)?$/.test(value),'pax-time');
    else need(/^NODETAR\.[A-Za-z0-9_.-]+$/.test(key),'pax-key');
    need(!/[\x00-\x1f\x7f]/.test(value),'pax-value');off=end;
  }
  need(off===data.length,'pax-length');return records;
}
export function parsePax(data){return Object.keys(paxRecords(data)).sort();}
export function compareLegacyPax(data,rawName,rawSize) {
  const records=paxRecords(data,true);safeName(rawName);
  need(Object.hasOwn(records,'path')&&records.path===rawName,'pax-path-mismatch');
  need(Object.hasOwn(records,'size')&&Number(records.size)===rawSize,'pax-size-mismatch');
  return records;
}
function octal(b){const s=tarText(b).trim();need(/^[0-7]+$/.test(s),'tar-number');const n=parseInt(s,8);need(Number.isSafeInteger(n),'tar-number');return n;}
export function packageMembers(gzip,integrity) {
  need(gzip.length<=64*1024*1024,'compressed-cap');verifyIntegrity(gzip,integrity);
  let tar;try{tar=gunzipSync(gzip,{maxOutputLength:256*1024*1024});}catch{throw new RecipeError('decompression');}
  const rows=[],names=[],kinds=new Map();const legacy=integrity===legacyException.integrity;let root,ended=false,total=0,pendingPax=null;
  for(let off=0;off+512<=tar.length;) {
    const h=tar.subarray(off,off+512);if(h.every(x=>x===0)){need(!pendingPax,'pax-follow');need(off+1024<=tar.length&&tar.subarray(off+512,off+1024).every(x=>x===0),'tar-end');need(tar.subarray(off).every(x=>x===0),'tar-trailing');ended=true;break;}
    const sum=octal(h.subarray(148,156));let actual=0;for(let i=0;i<512;i++)actual+=i>=148&&i<156?32:h[i];need(sum===actual,'tar-checksum');
    const prefix=tarText(h.subarray(345,500));let name=(prefix?prefix+'/':'')+tarText(h.subarray(0,100));
    const type=String.fromCharCode(h[156]);
    if(type==='x') {
      need(!pendingPax,'pax-follow');safeName(name);const size=octal(h.subarray(124,136));need(size<=4096,'pax-size');need(off+512+size<=tar.length,'tar-bounds');const metadata=Buffer.from(tar.subarray(off+512,off+512+size));paxRecords(metadata,legacy);off+=512+Math.ceil(size/512)*512;pendingPax=metadata;continue;
    }
    if(type==='g') {
      need(!pendingPax,'pax-follow');
      need(off===0&&name==='pax_global_header','pax-global');const size=octal(h.subarray(124,136));need(size===52,'pax-global');
      need(/^52 comment=[a-f0-9]{40}\n$/.test(tar.subarray(off+512,off+512+size).toString('utf8')),'pax-global');off+=1024;continue;
    }
    need(type==='0'||type==='\0'||type==='5','tar-type');
    if(type==='5')name=name.replace(/\/$/,'');safeName(name);const parts=name.split('/');
    if(!root)root=parts[0];need(parts[0]===root,'tar-root');
    const size=octal(h.subarray(124,136));if(pendingPax){if(legacy)compareLegacyPax(pendingPax,name,size);pendingPax=null;}need(size<=64*1024*1024,'member-cap');need(type!=='5'||size===0,'directory-size');
    const begin=off+512,end=begin+size;need(end<=tar.length,'tar-bounds');off=begin+Math.ceil(size/512)*512;
    if(parts.length===1){need(type==='5','root-file');continue;}
    const relative=parts.slice(1).join('/');names.push(relative);kinds.set(relative,type==='5'?'directory':'file');
    total+=size;need(total<=256*1024*1024&&names.length<=25000,'archive-cap');
    rows.push({path:relative,kind:type==='5'?'directory':'file',bytes:size,sha256:type==='5'?null:digest(tar.subarray(begin,end)),data:type==='5'?null:Buffer.from(tar.subarray(begin,end))});
  }
  need(!pendingPax,'pax-follow');need(ended,'tar-end');checkNames(names);
  for(const row of rows) { const parts=row.path.split('/');for(let i=1;i<parts.length;i++)need(kinds.get(parts.slice(0,i).join('/'))!=='file','file-parent'); }
  need(rows.some(x=>x.path==='package.json'&&x.kind==='file'),'package-json');
  if(legacy){let metadata;try{metadata=JSON.parse(decode(rows.find(x=>x.path==='package.json').data));}catch{throw new RecipeError('legacy-identity');}need(metadata.name===legacyException.name&&metadata.version===legacyException.version,'legacy-identity');}
  return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function canonical(value) {
  if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
  if(typeof value==='number'){need(Number.isFinite(value),'canonical');return JSON.stringify(value);}
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  need(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype,'canonical');
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
export function recipeEvidence({sourceTree,backendLock,frontendLock,inventory,manifest,pinnedProcessVersions}) {
  need(/^[a-f0-9]{40}$/.test(sourceTree),'source-tree');
  return {format:1,sourceTree,backendLockSha256:digest(backendLock),frontendLockSha256:digest(frontendLock),archiveHashes:{node:pins.node.sha256,pg:pins.pg.sha256},expectedEngineHashes:pins.engines.map(({name,sha256,gzipSha256})=>({name,sha256,gzipSha256})),inventorySha256:digest(Buffer.from(canonical([...inventory].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)))),manifestSha256:digest(manifest),processVersions:pinnedProcessVersions??null,qualification:'source-only-recipe-components',distribution:'blocked',runtime:'blocked-P2-private-target-and-bounded-stop',audit:'historical full21 including5high, runtime6moderate; not current clean-security proof'};
}
