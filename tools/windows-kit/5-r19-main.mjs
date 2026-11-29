// Same-run tree labels are measurements. Independent reviewed-tree comparison is post-run only.
// Adapter SOURCE candidate only. No app/DB/listener, no upload of assembled bytes.
import fs from 'node:fs';import path from 'node:path';import{spawnSync}from 'node:child_process';
import{pins,digest,canonical,lockRecipe,verifyEngine,checkNames,safeName,RecipeError}from './recipe.mjs';
import{consumeArchive,materializePackages}from './materialize.mjs';import{measuredSameRun,schemaEngineSlot,queryEngineSlot}from './first-party.mjs';import{assemble}from './assemble.mjs';
const need=(x,c)=>{if(!x)throw new RecipeError(c);};
const [phase,stage,kit,source]=process.argv.slice(2);const reportPath=path.join(stage,'r19-report.json');
let report=fs.existsSync(reportPath)?JSON.parse(fs.readFileSync(reportPath)): {format:1,complete:false,cleanup:false,distribution:'blocked',runtime:'not-qualified',checks:{},requiredEmptyDirectories:[]};
const json=(p,x)=>fs.writeFileSync(p,JSON.stringify(x,null,2)+'\n',{flag:'wx'});
const root=path.resolve(source),tree=process.env.R19_SOURCE_TREE,runId=process.env.GITHUB_RUN_ID;
need(process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true','runner');need(/^[a-f0-9]{40}$/.test(tree)&&/^[0-9]+$/.test(runId),'source-identity');
need(path.resolve(kit)===`C:\\hms-r19-${runId}`,'kit-path');
function files(dir,prefix=''){
 const result=[];need(!fs.lstatSync(dir).isSymbolicLink(),'junction');
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name),name=prefix+e.name,stat=fs.lstatSync(p);safeName(name);need(!stat.isSymbolicLink(),'junction');if(stat.isDirectory())result.push(...files(p,name+'/'));else{need(stat.isFile()&&stat.nlink===1,'file-kind');result.push({path:name,kind:'file',link:false,data:fs.readFileSync(p)});}}
 return result;
}
function writeMembers(base,rows){checkNames(rows.map(r=>r.path));for(const row of rows){const p=path.join(base,...row.path.split('/'));if(row.kind==='directory'){fs.mkdirSync(p,{recursive:true});continue;}need(row.kind==='file'&&Buffer.isBuffer(row.data)&&digest(row.data)===row.sha256,'member');fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,row.data,{flag:'wx'});}}
function run(exe,args,cwd,env={},timeout=120000){const r=spawnSync(exe,args,{cwd,env:{SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:stage,TMP:stage,USERPROFILE:stage,PATH:path.dirname(exe),CHECKPOINT_DISABLE:'1',PRISMA_HIDE_UPDATE_MESSAGE:'1',PRISMA_GENERATE_SKIP_AUTOINSTALL:'1',...env},timeout,encoding:'utf8',maxBuffer:1024*1024,windowsHide:true});if(r.error||r.status!==0){if(fs.existsSync(args.at(-1))&&args.at(-1).endsWith('.json')){const d=JSON.parse(fs.readFileSync(args.at(-1)));if(d.failure){report.childFailure=d.failure;report.childDiagnostics=d;}}throw new RecipeError('child-status');}return r.stdout;}
const engineEnv=()=>({PRISMA_SCHEMA_ENGINE_BINARY:path.join(kit,'provisioning/engines/schema-engine.exe'),PRISMA_QUERY_ENGINE_LIBRARY:path.join(kit,'provisioning/engines/query_engine.dll.node'),DATABASE_URL:'postgresql://fictional:fictional@127.0.0.1:1/r19_no_database?connect_timeout=1'});
try{
 if(phase==='materialize'){
  need(!fs.existsSync(kit),'existing-kit');const work=path.join(stage,'materialized');fs.mkdirSync(work);const locks={backend:fs.readFileSync(path.join(root,'backend/package-lock.json')),frontend:fs.readFileSync(path.join(root,'frontend/package-lock.json'))};
  need(digest(locks.backend)==='0acf0698eb4faaff387e263bc7a4ede7d1af292a0829caa21ca6e76659b55d1b'&&digest(locks.frontend)==='a17a6791edd3c8f990221035b7c259fceed2cee0fcd56234b7f94c5f7de002e4','lock-hash');
  const lock=JSON.parse(locks.backend),recipe=lockRecipe(lock),map=new Map(),index=JSON.parse(fs.readFileSync(path.join(stage,'tarballs/index.json')));
  for(const row of [...recipe.production,...recipe.initOnly]){if(map.has(row.path))continue;const i=index.find(x=>x.path===row.path);need(i&&i.integrity===row.integrity,'tarball-index');map.set(row.path,fs.readFileSync(path.join(stage,'tarballs',i.file)));}
  const packages=materializePackages(lock,map);writeMembers(work,packages.members);
  const archiveReports={};for(const kind of ['node','pg'])archiveReports[kind]=consumeArchive(kind,fs.readFileSync(path.join(stage,kind+'.zip')),row=>writeMembers(work,[row]));
  const schema=fs.readFileSync(path.join(stage,'schema-engine.exe')),query=fs.readFileSync(path.join(stage,'query_engine.dll.node'));
  const engineEvidence=[];for(const[name,raw]of [['schema-engine.exe',schema],['query_engine.dll.node',query]])engineEvidence.push(verifyEngine(name,raw,fs.readFileSync(path.join(stage,name+'.gz')),fs.readFileSync(path.join(stage,name+'.sha256'),'utf8')));
  writeMembers(work,[queryEngineSlot({raw:query,gzip:fs.readFileSync(path.join(stage,'query_engine.dll.node.gz')),publishedChecksum:fs.readFileSync(path.join(stage,'query_engine.dll.node.sha256'),'utf8')}).member]);
  writeMembers(work,[schemaEngineSlot({raw:schema,gzip:fs.readFileSync(path.join(stage,'schema-engine.exe.gz')),publishedChecksum:fs.readFileSync(path.join(stage,'schema-engine.exe.sha256'),'utf8')}).member]);
  // Generate later in checkout with locked tools. No generated artifact imported yet.
  report={...report,sourceTree:tree,runId,lockHashes:{backend:digest(locks.backend),frontend:digest(locks.frontend)},archives:archiveReports,engines:engineEvidence,packageInventoryHash:packages.inventorySha256,inputs:{nodeArchive:pins.node.sha256,pgArchive:pins.pg.sha256,engineCommit:pins.engineCommit,engines:pins.engines,tarballIndexSha256:digest(Buffer.from(canonical(index))),frozenException:'buffer-equal-constant-time-1.0.1-exact-sha512'},provisioning:{generation:'checkout-lock-exact',version:pins.prismaVersion},checks:{materialized:true}};
  json(path.join(stage,'materialize-ready.json'),{ok:true});
 }else if(phase==='assemble'){
  const work=path.join(stage,'materialized'),entries=[];let mapsExcluded=0;
  for(const [disk,prefix]of [[path.join(root,'backend/dist'),'backend/dist/'],[path.join(root,'frontend/dist'),'frontend/dist/'],[path.join(root,'backend/prisma/migrations'),'backend/prisma/migrations/'],[path.join(root,'backend/prisma/demo'),'backend/prisma/demo/']])for(const row of files(disk,prefix)){if(row.path.endsWith('.map')){mapsExcluded++;continue;}entries.push(row);}
  for(const [from,to]of [['backend/package.json','backend/package.json'],['backend/prisma/schema.prisma','backend/prisma/schema.prisma'],['tools/windows-kit/config/defaults.json','config/defaults.json']]){const p=path.join(root,from);need(!fs.lstatSync(p).isSymbolicLink(),'junction');entries.push({path:to,kind:'file',link:false,data:fs.readFileSync(p)});}
  const defaults=fs.readFileSync(path.join(root,'tools/windows-kit/config/defaults.json'));
  const build=measuredSameRun({entries,sourceTree:tree,expectedSourceTree:tree,runId,destination:kit,defaultsBytes:defaults,expectedDefaultsSha256:'96cea335530f7d60d99418b81c7a310a7929cce44b673448b4969df9f9e67d09'});
  const generatedEntries=files(path.join(root,'backend/node_modules/.prisma/client'),'backend/node_modules/.prisma/client/');
  for(const name of ['index.js','default.js','package.json','schema.prisma'])need(generatedEntries.some(r=>r.path==='backend/node_modules/.prisma/client/'+name),'generated-closure');
  need(generatedEntries.find(r=>r.path==='backend/node_modules/.prisma/client/schema.prisma').data.equals(fs.readFileSync(path.join(root,'backend/prisma/schema.prisma'))),'generated-schema-mismatch');
  const copies=generatedEntries.filter(r=>/query_engine.*\.dll\.node$/i.test(r.path));need(copies.length<=1,'generated-engine-count');report.queryPlacement=copies.length?'explicit-slot-and-pinned-generated-copy':'explicit-slot-only';
  const generated=measuredSameRun({entries:generatedEntries,sourceTree:tree,expectedSourceTree:tree,runId,destination:kit,generated:true});
  writeMembers(work,build.members);writeMembers(work,generated.members);
  const all=files(work).map(r=>({path:r.path,bytes:r.data.length,sha256:digest(r.data)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const manifest=assemble({input:work,output:kit,sourceTree:tree,buildIdentity:'r19-'+runId,expectedFiles:all});
  report.measurements={build:build.measurement,buildSha256:build.measurementSha256,generated:generated.measurement,generatedSha256:generated.measurementSha256,afterBuild:all,afterRelocation:manifest.files,inventorySha256:digest(Buffer.from(canonical(all))),manifestSha256:digest(fs.readFileSync(path.join(kit,'manifest.json'))),mapsExcluded,claim:build.claim};report.checks.assembled=true;
 }else if(phase==='load'){
  need(report.checks.assembled===true,'assembly-required');const node=path.join(kit,'runtime/node.exe'),backend=path.join(kit,'backend'),env=engineEnv();
  const nativeOut=path.join(stage,'native-load.json');run(node,[path.join(root,'tools/windows-kit/r19-child.cjs'),'native',kit,nativeOut],backend,env);report.native=JSON.parse(fs.readFileSync(nativeOut));
  const version=run(node,[path.join(kit,'provisioning/node_modules/prisma/build/index.js'),'--version'],backend,env);need(version.includes('5.22.0'),'cli-version');report.checks.cliVersion=true;
  for(const exe of ['postgres','initdb','pg_ctl']){const stdout=run(path.join(kit,'runtime/pg/bin',exe+'.exe'),['--version'],backend);need(stdout.includes('17.12'),'pg-version');}report.checks.pgVersions=true;
  const wrongOut=path.join(stage,'wrong-engine.json');run(node,[path.join(root,'tools/windows-kit/r19-child.cjs'),'wrong-engine',kit,wrongOut],backend,{...env,PRISMA_QUERY_ENGINE_LIBRARY:path.join(kit,'missing-engine.dll.node')},30000);report.wrongEngine=JSON.parse(fs.readFileSync(wrongOut));
  report.relocation={assets:'not-tested',wrongCwd:'not-tested',applicationStarted:false};report.checks.load=true;
 }else throw new RecipeError('phase');
}catch(e){report.failure='adapter-validation-failed';report.adapterDiagnostic={step:phase,phase:'validation'};process.exitCode=1;}
fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
