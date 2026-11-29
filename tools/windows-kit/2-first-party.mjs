// Approved build-output bridge only. Pure bytes, no filesystem traversal or execution.
import {RecipeError,safeName,checkNames,digest,canonical,destinationPaths,pins,verifyEngine}from './recipe.mjs';
const need=(x,c)=>{if(!x)throw new RecipeError(c);};
const sourceTreePattern=/^[a-f0-9]{40}$/;
const roots=['backend/dist/','frontend/dist/','backend/prisma/migrations/','backend/prisma/demo/'];
const localFiles=new Set(['local-demo/hms-local.mjs','local-demo/check-ready.mjs','local-demo/build-manifest.mjs','local-demo/platform-path.mjs']);
function pathAllowed(name){return roots.some(root=>name.startsWith(root))||name==='backend/package.json'||name==='backend/prisma/schema.prisma'||localFiles.has(name)||name==='config/defaults.json';}
function outputPath(name,generated){
 safeName(name);
 if(generated)need(name.startsWith('backend/node_modules/.prisma/client/')&&name.length>'backend/node_modules/.prisma/client/'.length,'generated-root');
 else need(pathAllowed(name),'first-party-root');
 need(!name.split('/').some(p=>/^(?:\.env(?:\..*)?|\.git|logs?|caches?|browser-cache|playwright|test-results|pgdata)$/i.test(p)),'private-artifact');
 need(!/\.(?:log|map|zip|dump|backup|pem|key|pfx)$/i.test(name),'private-artifact');
 need(!/(?:^|\/)(?:config\.json|recovery-key|storageState\.json|cookies\.json)$/i.test(name),'private-artifact');
 need(!/\.(?:exe|dll|node)$/i.test(name)||generated,'first-party-binary');
}
function scanText(path,bytes,generated){
 const textual=/\.(?:js|mjs|cjs|json|html|css|sql|prisma|md|txt|toml|ts)$/i.test(path);
 if(!textual)return;
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new RecipeError('first-party-utf8');}
 need(!/(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|postgres(?:ql)?:\/\/[^\s"']+:[^\s"']+@)/.test(text),'secret-pattern');
 need(!/sourceMappingURL\s*=\s*(?:data:|[A-Za-z]:[\\/]|file:)/i.test(text),'source-map-path');
 // Generated Prisma JS contains source resolution logic and known build paths. Its
 // relocation and explicit-engine negative proof belong to the Windows adapter.
 if(path==='config/defaults.json'){
  let config;try{config=JSON.parse(text);}catch{throw new RecipeError('defaults');}
  need(config&&Object.getPrototypeOf(config)===Object.prototype,'defaults');
  const keys=Object.keys(config).sort();need(canonical(keys)===canonical(['fictional','httpPort','pgPort','schemaVersion']),'defaults');
  need(config.fictional===true&&config.schemaVersion===1&&Number.isInteger(config.httpPort)&&config.httpPort>=1024&&config.httpPort<=65535&&Number.isInteger(config.pgPort)&&config.pgPort>=1024&&config.pgPort<=65535&&config.httpPort!==config.pgPort,'defaults');
 }
}
function bridge(entries,approval,expectedApprovalSha256,generated=false){
 need(/^[a-f0-9]{64}$/.test(expectedApprovalSha256)&&digest(Buffer.from(canonical(approval)))===expectedApprovalSha256,'approval-digest');
 return validatedEntries(entries,approval,generated);
}
function validatedEntries(entries,approval,generated=false){
 need(approval&&sourceTreePattern.test(approval.sourceTree),'source-tree');
 need(Array.isArray(entries)&&Array.isArray(approval.files),'inventory');
 const ordered=[...approval.files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);need(canonical(ordered)===canonical(approval.files),'inventory-order');checkNames(approval.files.map(r=>r.path));
 need(entries.length<=20000,'entry-cap');need(entries.length===approval.files.length,'inventory-count');let total=0;const supplied=new Map();
 for(const e of entries){need(e&&e.kind==='file'&&e.link===false&&Buffer.isBuffer(e.data),'entry-kind');need(e.data.length<=128*1024*1024,'file-cap');total+=e.data.length;need(total<=512*1024*1024,'total-cap');outputPath(e.path,generated);need(!supplied.has(e.path),'duplicate');supplied.set(e.path,e);}
 const result=[];
 for(const row of approval.files){outputPath(row.path,generated);need(canonical(Object.keys(row).sort())===canonical(['bytes','path','sha256']),'inventory-row');need(Number.isSafeInteger(row.bytes)&&row.bytes>=0&&/^[a-f0-9]{64}$/.test(row.sha256),'inventory-row');const e=supplied.get(row.path);need(e&&e.data.length===row.bytes&&digest(e.data)===row.sha256,'inventory-mismatch');scanText(row.path,e.data,generated);if(generated&&/query_engine.*\.dll\.node$/i.test(row.path))need(row.sha256===pins.engines.find(x=>x.name==='query_engine.dll.node').sha256,'generated-engine-hash');result.push({path:row.path,kind:'file',bytes:row.bytes,sha256:row.sha256,data:Buffer.from(e.data)});}
 return result;
}
export function firstPartyOutputs({entries,approval,expectedApprovalSha256,destination,expectedSourceTree}){
 need(approval?.origin==='reviewed-build-output-inventory','approval-origin');need(sourceTreePattern.test(expectedSourceTree)&&approval.sourceTree===expectedSourceTree,'source-tree');const rows=bridge(entries,approval,expectedApprovalSha256);destinationPaths(destination,rows.map(r=>r.path));
 for(const required of ['backend/package.json','backend/dist/src/main.js','frontend/dist/index.html','backend/prisma/schema.prisma','config/defaults.json'])need(rows.some(r=>r.path===required),'first-party-required');
 return{members:rows,inventory:approval.files,sourceTree:approval.sourceTree,qualification:'build-bridge-only-not-launchable',generatedClient:'separate-accepted-Windows-run-slot',absolutePathScan:rows.filter(r=>/\.(?:js|mjs|cjs)$/.test(r.path)).reduce((n,r)=>n+(r.data.toString('utf8').match(/\/home\/runner|D:\\a\\|C:\\Users/gi)||[]).length,0),distribution:'blocked'};
}
export function generatedClientSlot({entries,approval,expectedApprovalSha256,destination,expectedSourceTree,expectedRunId}){
 need(sourceTreePattern.test(expectedSourceTree)&&/^[1-9][0-9]{0,19}$/.test(expectedRunId),'run-identity');
 need(approval?.origin==='accepted-Windows-generated-client'&&approval.platform==='win32'&&approval.arch==='x64'&&approval.sourceTree===expectedSourceTree&&approval.runId===expectedRunId,'run-identity');
 need(approval.prismaVersion==='5.22.0'&&approval.engineCommit==='605197351a3c8bdd595af2d2a9bc3025bca48ea2','engine-version');
 const rows=bridge(entries,approval,expectedApprovalSha256,true);destinationPaths(destination,rows.map(r=>r.path));need(rows.some(r=>r.path==='backend/node_modules/.prisma/client/index.js'),'generated-required');
 return{members:rows,inventory:approval.files,sourceTree:approval.sourceTree,runId:approval.runId,qualification:'generated-slot-byte-bridge-only-not-load-qualified',distribution:'blocked'};
}

export function schemaEngineSlot({raw,gzip,publishedChecksum}){
 const evidence=verifyEngine('schema-engine.exe',raw,gzip,publishedChecksum);
 return{member:{path:'provisioning/engines/schema-engine.exe',kind:'file',bytes:raw.length,sha256:evidence.sha256,data:Buffer.from(raw)},evidence,distribution:'blocked'};
}

export function measuredSameRun({entries,sourceTree,runId,expectedSourceTree,destination,generated=false,defaultsBytes,expectedDefaultsSha256}){
 need(sourceTreePattern.test(sourceTree)&&sourceTree===expectedSourceTree&&/^[1-9][0-9]{0,19}$/.test(runId),'run-identity');
 need(Array.isArray(entries),'inventory');
 const files=entries.map(e=>({path:e.path,bytes:e.data.length,sha256:digest(e.data)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const measurement={provenance:'measured-same-run',sourceTree,runId,platform:'win32',arch:'x64',generated,files};
 const rows=validatedEntries(entries,measurement,generated);destinationPaths(destination,rows.map(r=>r.path));
 if(!generated){
  need(Buffer.isBuffer(defaultsBytes)&&digest(defaultsBytes)===expectedDefaultsSha256,'defaults-source-hash');
  need(rows.find(r=>r.path==='config/defaults.json')?.data.equals(defaultsBytes),'defaults-source-bytes');
  for(const name of ['backend/package.json','backend/dist/src/main.js','frontend/dist/index.html','backend/prisma/schema.prisma','config/defaults.json'])need(rows.some(r=>r.path===name),'first-party-required');
 }else need(rows.some(r=>r.path==='backend/node_modules/.prisma/client/index.js'),'generated-required');
 return{members:rows,measurement,measurementSha256:digest(Buffer.from(canonical(measurement))),claim:'measured from reviewed tree and pinned inputs; builds not shown reproducible; outputs not independently pre-approved',distribution:'blocked'};
}

export function queryEngineSlot({raw,gzip,publishedChecksum}){
 const evidence=verifyEngine('query_engine.dll.node',raw,gzip,publishedChecksum);
 return{member:{path:'provisioning/engines/query_engine.dll.node',kind:'file',bytes:raw.length,sha256:evidence.sha256,data:Buffer.from(raw)},evidence,distribution:'blocked'};
}
