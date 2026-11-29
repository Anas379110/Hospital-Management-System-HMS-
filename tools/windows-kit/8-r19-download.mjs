// Job-owned connected preparation, total and per-file wall-clock deadlines.
import fs from 'node:fs';import path from 'node:path';import{gunzipSync}from 'node:zlib';import{lockRecipe,verifyIntegrity,pins,digest,verifyEngine}from './recipe.mjs';
const [root,stage]=process.argv.slice(2),started=Date.now(),totalMs=600000;
async function download(url,cap,timeoutMs){
 const remaining=totalMs-(Date.now()-started);if(remaining<=0)throw Error('download-total-deadline');
 const signal=AbortSignal.timeout(Math.min(timeoutMs,remaining));
 const response=await fetch(url,{signal});if(!response.ok)throw Error('download-status');
 const parts=[];let count=0;for await(const chunk of response.body){count+=chunk.length;if(count>cap)throw Error('download-cap');parts.push(chunk);}return Buffer.concat(parts);
}
for(const kind of ['node','pg']){
 const bytes=await download(pins[kind].url,kind==='node'?40*1024*1024:400*1024*1024,180000);
 if(digest(bytes)!==pins[kind].sha256)throw Error('archive-pin');fs.writeFileSync(path.join(stage,kind+'.zip'),bytes,{flag:'wx'});
}
const base='https://binaries.prisma.sh/all_commits/'+pins.engineCommit+'/windows/';
for(const pin of pins.engines){
 const gzip=await download(base+pin.name+'.gz',64*1024*1024,60000),checksum=await download(base+pin.name+'.sha256',4096,30000);
 if(digest(gzip)!==pin.gzipSha256)throw Error('engine-gzip-pin');
 const raw=gunzipSync(gzip,{maxOutputLength:64*1024*1024});verifyEngine(pin.name,raw,gzip,checksum.toString('utf8'));
 for(const [suffix,bytes]of [['',raw],['.gz',gzip],['.sha256',checksum]])fs.writeFileSync(path.join(stage,pin.name+suffix),bytes,{flag:'wx'});
}
const dir=path.join(stage,'tarballs');fs.mkdirSync(dir);const lock=JSON.parse(fs.readFileSync(path.join(root,'backend/package-lock.json'))),recipe=lockRecipe(lock),rows=new Map([...recipe.production,...recipe.initOnly].map(x=>[x.path,x])),index=[];
for(const row of rows.values()){
 const bytes=await download(row.resolved,64*1024*1024,30000);verifyIntegrity(bytes,row.integrity);
 const file=index.length+'.tgz';fs.writeFileSync(path.join(dir,file),bytes,{flag:'wx'});index.push({path:row.path,integrity:row.integrity,file});
}
fs.writeFileSync(path.join(dir,'index.json'),JSON.stringify(index)+'\n',{flag:'wx'});
