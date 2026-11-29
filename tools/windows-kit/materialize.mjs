// Pure bytes in, approved member bytes out. No fetch, extraction to disk or process launch.
import {inflateRawSync}from 'node:zlib';
import {RecipeError,safeName,checkNames,packageMembers,lockRecipe,digest,canonical,verifyArchive}from './recipe.mjs';
const need=(x,code)=>{if(!x)throw new RecipeError(code);};
function crc32(b){let crc=0xffffffff;for(const byte of b){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;}
const decoder=new TextDecoder('utf-8',{fatal:true});
function text(b,flags){need((flags&0x800)!==0||b.every(x=>x<128),'zip-encoding');try{return decoder.decode(b);}catch{throw new RecipeError('utf8');}}
export function zipPreflight(bytes){
 need(Buffer.isBuffer(bytes)&&bytes.length>=22&&bytes.length<=1024*1024*1024,'zip-size');
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}
 need(end>=0,'zip-end');need(bytes.readUInt16LE(end+4)===0&&bytes.readUInt16LE(end+6)===0,'zip-disk');const count=bytes.readUInt16LE(end+10),cdSize=bytes.readUInt32LE(end+12),cdOffset=bytes.readUInt32LE(end+16);
 need(count>0&&count<65535&&count===bytes.readUInt16LE(end+8)&&cdSize!==0xffffffff&&cdOffset!==0xffffffff,'zip64-or-count');need(cdOffset+cdSize===end,'zip-central-bounds');
 let at=cdOffset,total=0;const rows=[],spans=[];
 for(let n=0;n<count;n++){
  need(at+46<=end&&bytes.readUInt32LE(at)===0x02014b50,'zip-central');
  const madeBy=bytes.readUInt16LE(at+4),flags=bytes.readUInt16LE(at+8),method=bytes.readUInt16LE(at+10),crc=bytes.readUInt32LE(at+16),compressed=bytes.readUInt32LE(at+20),size=bytes.readUInt32LE(at+24),nameLen=bytes.readUInt16LE(at+28),extraLen=bytes.readUInt16LE(at+30),commentLen=bytes.readUInt16LE(at+32),disk=bytes.readUInt16LE(at+34),attr=bytes.readUInt32LE(at+38),local=bytes.readUInt32LE(at+42);
  need((flags&~0x808)===0,'zip-flags');need(method===0||method===8,'zip-method');need(disk===0&&size!==0xffffffff&&compressed!==0xffffffff&&local!==0xffffffff,'zip64-or-disk');
  need(at+46+nameLen+extraLen+commentLen<=end,'zip-central');const rawName=bytes.subarray(at+46,at+46+nameLen),name=text(rawName,flags),directory=name.endsWith('/'),relative=directory?name.slice(0,-1):name;safeName(relative);
  const unixType=(attr>>>16)&0xf000;need((madeBy>>>8)!==3||unixType===0||unixType===(directory?0x4000:0x8000),'zip-link-type');need(!((attr&0x10)!==0&&!directory),'zip-directory');
  need(size<=256*1024*1024&&compressed<=256*1024*1024,'zip-member-cap');total+=size;need(total<=1536*1024*1024,'zip-total-cap');need(!directory||size===0,'zip-directory');
  function extras(start,len){let p=start;while(p<start+len){need(p+4<=start+len,'zip-extra');const tag=bytes.readUInt16LE(p),l=bytes.readUInt16LE(p+2);need(tag!==1,'zip64');need(tag!==0x7075&&tag!==0x000d&&tag!==0x756e,'zip-extra-override');p+=4+l;need(p<=start+len,'zip-extra');}}
  extras(at+46+nameLen,extraLen);
  need(local+30<=cdOffset&&bytes.readUInt32LE(local)===0x04034b50,'zip-local');const lf=bytes.readUInt16LE(local+6),lm=bytes.readUInt16LE(local+8),ln=bytes.readUInt16LE(local+26),le=bytes.readUInt16LE(local+28);
  need(lf===flags&&lm===method&&ln===nameLen,'zip-local-mismatch');need(local+30+ln+le<=cdOffset&&bytes.subarray(local+30,local+30+ln).equals(rawName),'zip-local-name');extras(local+30+ln,le);
  const dataAt=local+30+ln+le,dataEnd=dataAt+compressed;need(dataEnd<=cdOffset,'zip-data-bounds');let spanEnd=dataEnd;
  if(flags&8){let d=dataEnd;need(d+4<=cdOffset,'zip-descriptor');if(bytes.readUInt32LE(d)===0x08074b50)d+=4;need(d+12<=cdOffset&&bytes.readUInt32LE(d)===crc&&bytes.readUInt32LE(d+4)===compressed&&bytes.readUInt32LE(d+8)===size,'zip-descriptor');spanEnd=d+12;}
  else need(bytes.readUInt32LE(local+14)===crc&&bytes.readUInt32LE(local+18)===compressed&&bytes.readUInt32LE(local+22)===size,'zip-local-mismatch');
  rows.push({path:relative,kind:directory?'directory':'file',bytes:size,method,compressed,dataAt,dataEnd,crc});spans.push([local,spanEnd]);at+=46+nameLen+extraLen+commentLen;
 }
 need(at===end,'zip-central-count');spans.sort((a,b)=>a[0]-b[0]);let last=0;for(const[start,finish]of spans){need(start===last,'zip-gap-or-overlap');last=finish;}need(last===cdOffset,'zip-gap-or-overlap');
 checkNames(rows.map(x=>x.path));const kinds=new Map(rows.map(x=>[x.path,x.kind]));for(const r of rows){const parts=r.path.split('/');for(let i=1;i<parts.length;i++)need(kinds.get(parts.slice(0,i).join('/'))!=='file','file-parent');}
 return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
function decodedMember(bytes,row){
 let data;try{data=row.method===0?Buffer.from(bytes.subarray(row.dataAt,row.dataEnd)):inflateRawSync(bytes.subarray(row.dataAt,row.dataEnd),{maxOutputLength:Math.max(1,row.bytes)});}catch{throw new RecipeError('zip-inflate');}
 need(data.length===row.bytes&&crc32(data)===row.crc,'zip-content');
 return {path:row.path,kind:row.kind,bytes:row.bytes,sha256:row.kind==='directory'?null:digest(data),data:row.kind==='directory'?null:data};
}
export function zipMembers(bytes){return zipPreflight(bytes).map(row=>decodedMember(bytes,row));}
function selectedPath(kind,row){
 if(kind==='node'){if(row.path==='node-v22.23.5-win-x64/node.exe')return 'runtime/node.exe';if(row.path==='node-v22.23.5-win-x64/LICENSE')return 'runtime/NODE-LICENSE';return null;}
 return /^pgsql\/(?:bin|lib|share)(?:\/|$)/.test(row.path)?'runtime/pg/'+row.path.slice(6):null;
}
export function consumeArchive(kind,bytes,consumer){
 verifyArchive(kind,bytes);need(typeof consumer==='function','consumer');const all=zipPreflight(bytes),inventory=[];
 for(const row of all){const target=selectedPath(kind,row);if(target){const decoded=decodedMember(bytes,row);decoded.path=target;consumer(decoded);const {data,...metadata}=decoded;inventory.push(metadata);}}
 need(inventory.some(r=>r.path===(kind==='node'?'runtime/node.exe':'runtime/pg/bin/postgres.exe')),'archive-required');if(kind==='node')need(inventory.length===2,'archive-required');
 return {inventory,preflight:{members:all.length,declaredBytes:all.reduce((n,r)=>n+r.bytes,0),selectedMembers:inventory.length,selectedBytes:inventory.reduce((n,r)=>n+r.bytes,0),unselectedContent:'not-inflated-not-crc-checked; whole-archive-sha256-pinned',selectedContent:'bounded-inflate-crc-sha256'},rootNotices:all.filter(r=>/^[^/]+\/[^/]+$/.test(r.path)&&/licen[sc]e|copyright|notice|readme/i.test(r.path)&&!selectedPath(kind,r)).map(({path,bytes})=>({path,bytes}))};
}
export function archiveComponents(kind,bytes){const rows=[];consumeArchive(kind,bytes,row=>rows.push(row));return rows;}
export function materializePackages(lock,tarballs){
 const recipe=lockRecipe(lock);need(tarballs instanceof Map,'tarball-input');const needed=new Map([...recipe.production,...recipe.initOnly].map(r=>[r.path,r]));need(tarballs.size===needed.size&&[...tarballs.keys()].every(k=>needed.has(k)),'tarball-set');
 const cache=new Map();for(const[key,row]of needed){const members=packageMembers(tarballs.get(key),row.integrity),meta=members.find(m=>m.path==='package.json');let pkg;try{pkg=JSON.parse(meta.data.toString('utf8'));}catch{throw new RecipeError('package-metadata');}const name=key.slice(key.lastIndexOf('node_modules/')+13);need(pkg.name===name&&pkg.version===row.version,'package-identity');cache.set(key,members);}
 const output=[];for(const[section,entries]of [['production',recipe.production],['init-only',recipe.initOnly]])for(const row of entries)for(const member of cache.get(row.path))output.push({...member,path:(section==='production'?'backend/':'provisioning/')+row.path+'/'+member.path,section,package:row.path,integrity:row.integrity});
 checkNames(output.map(r=>r.path));const inventory=output.map(({data,...row})=>row).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return {members:output,inventory,inventorySha256:digest(Buffer.from(canonical(inventory))),recipe,distribution:'blocked',generatedClient:'not-included-pending-Windows-generation'};
}
