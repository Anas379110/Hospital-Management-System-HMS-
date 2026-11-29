// Job-owned connected preparation, total and per-file wall-clock deadlines.
import fs from 'node:fs';import path from 'node:path';import{gunzipSync}from 'node:zlib';import{lockRecipe,verifyIntegrity,pins,digest,verifyEngine}from './recipe.mjs';
import{downloadState}from './r19-diagnostic.mjs';
const [root,stage]=process.argv.slice(2),started=Date.now(),totalMs=600000;
const diagnostic=downloadState();let complete=false,terminalError;
async function download(url,cap,timeoutMs){
 diagnostic.phase('deadline');const remaining=totalMs-(Date.now()-started);if(remaining<=0)throw Error('download-total-deadline');
 const signal=AbortSignal.timeout(Math.min(timeoutMs,remaining));
 diagnostic.phase('fetch');const response=await fetch(url,{signal});diagnostic.status(response.status);diagnostic.length(response.headers.get('content-length'),cap);diagnostic.phase('status');if(!response.ok)throw Error('download-status');
 const parts=[];let count=0;diagnostic.phase('read');for await(const chunk of response.body){count+=chunk.length;diagnostic.bytes(count);diagnostic.phase('cap');if(count>cap)throw Error('download-cap');parts.push(chunk);diagnostic.phase('read');}return Buffer.concat(parts);
}
try{
for(const kind of ['node','pg']){
 diagnostic.item(kind);const bytes=await download(pins[kind].url,kind==='node'?40*1024*1024:400*1024*1024,180000);
 diagnostic.phase('pin');if(digest(bytes)!==pins[kind].sha256)throw Error('archive-pin');diagnostic.phase('write');fs.writeFileSync(path.join(stage,kind+'.zip'),bytes,{flag:'wx'});diagnostic.done();
}
const base='https://binaries.prisma.sh/all_commits/'+pins.engineCommit+'/windows/';
for(const pin of pins.engines){
 const engine=pin.name==='schema-engine.exe'?'schema-engine':'query-engine',checksumId=pin.name==='schema-engine.exe'?'schema-checksum':'query-checksum';
 diagnostic.item(engine);const gzip=await download(base+pin.name+'.gz',64*1024*1024,60000);const resumeEngine=diagnostic.hold();
 diagnostic.item(checksumId);const checksum=await download(base+pin.name+'.sha256',4096,30000);diagnostic.done();
 resumeEngine();diagnostic.phase('pin');if(digest(gzip)!==pin.gzipSha256)throw Error('engine-gzip-pin');diagnostic.phase('gunzip');const raw=gunzipSync(gzip,{maxOutputLength:64*1024*1024});diagnostic.phase('engine-verify');verifyEngine(pin.name,raw,gzip,checksum.toString('utf8'));
 diagnostic.phase('write');for(const [suffix,bytes]of [['',raw],['.gz',gzip],['.sha256',checksum]])fs.writeFileSync(path.join(stage,pin.name+suffix),bytes,{flag:'wx'});diagnostic.done();
}
diagnostic.item('tarball-setup');diagnostic.phase('write');const dir=path.join(stage,'tarballs');fs.mkdirSync(dir);diagnostic.phase('pin');const lock=JSON.parse(fs.readFileSync(path.join(root,'backend/package-lock.json'))),recipe=lockRecipe(lock),rows=new Map([...recipe.production,...recipe.initOnly].map(x=>[x.path,x])),index=[];
for(const row of rows.values()){
 diagnostic.item('tarball',index.length);const bytes=await download(row.resolved,64*1024*1024,30000);diagnostic.phase('pin');verifyIntegrity(bytes,row.integrity);
 diagnostic.phase('write');const file=index.length+'.tgz';fs.writeFileSync(path.join(dir,file),bytes,{flag:'wx'});index.push({path:row.path,integrity:row.integrity,file});diagnostic.done();
}
diagnostic.phase('write');fs.writeFileSync(path.join(dir,'index.json'),JSON.stringify(index)+'\n',{flag:'wx'});complete=true;
}catch(error){process.exitCode=1;terminalError=error;}
finally{try{fs.writeFileSync(path.join(stage,'r19-download-diagnostic.json'),JSON.stringify(diagnostic.result(complete,terminalError))+'\n',{flag:'wx'});}catch{/* Diagnostic write never changes the child outcome. */}}
