// Load-only child. Fixed typed diagnostics, never raw exception messages.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const [mode,kit,out]=process.argv.slice(2);
let result={mode,ok:false};
const need=(x,code)=>{if(!x){const e=Error();e.typed=code;throw e;}};
(async()=>{
 const backend=path.join(kit,'backend');
 if(mode==='native'){
  const bcrypt=require(path.join(backend,'node_modules/bcrypt'));
  need(await bcrypt.compare('fictional-r19-load',await bcrypt.hash('fictional-r19-load',4)),'bcrypt-failed');result.bcrypt=true;
  const engine=require(process.env.PRISMA_QUERY_ENGINE_LIBRARY);
  const allowed=['QueryEngine','version','debugPanic'];
  result.exports=Object.keys(engine).filter(k=>allowed.includes(k)).sort();result.otherExports=Object.keys(engine).filter(k=>!allowed.includes(k)).length;
  need(typeof engine.QueryEngine==='function'&&typeof engine.version==='function','engine-version-shape-unknown');
  result.queryLibrary=true;const v=engine.version();
  result.versionShape=v&&typeof v==='object'&&!Array.isArray(v)?'object':typeof v;
  need(v&&typeof v==='object'&&typeof v.commit==='string','engine-version-shape-unknown');
  need(v.commit==='605197351a3c8bdd595af2d2a9bc3025bca48ea2','engine-commit-mismatch');result.engineCommit=true;
  const client=require(path.join(backend,'node_modules/@prisma/client'));
  need(typeof client.PrismaClient==='function','client-constructor-failed');result.clientConstructor=true;
  // No constructor invocation and no $connect in positive mode.
  result.processVersions=process.versions;result.ok=true;
 }else if(mode==='wrong-engine'){
  need(!fs.existsSync(process.env.PRISMA_QUERY_ENGINE_LIBRARY),'negative-path-exists');
  const {PrismaClient}=require(path.join(backend,'node_modules/@prisma/client'));const client=new PrismaClient();let caught;
  try{await client.$connect();}catch(e){caught=e;}finally{await client.$disconnect().catch(()=>{});}
  need(caught&&caught.constructor?.name==='PrismaClientInitializationError','negative-class-unexpected');
  result={...result,ok:true,failureClass:'PrismaClientInitializationError',errorCode:typeof caught.errorCode==='string'&&/^P[0-9]{4}$/.test(caught.errorCode)?caught.errorCode:'none-or-unclassified',missingPathConfigured:true,networkFallback:'not-proven',loopbackAttempt:'not-measured'};
 }else need(false,'mode-invalid');
})().catch(e=>{result.failure=['bcrypt-failed','engine-version-shape-unknown','engine-commit-mismatch','client-constructor-failed','negative-path-exists','negative-class-unexpected','mode-invalid'].includes(e.typed)?e.typed:'native-load-failed';process.exitCode=1;}).finally(()=>fs.writeFileSync(out,JSON.stringify(result)));
