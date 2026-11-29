'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
module.exports=async function qualifyMain({home,databaseUrl,jwt,onToken,onPhase,onDiagnostic,onScan,onUiDiagnostic,onBootstrapExit}){
  const base=__dirname,cwd=path.join(base,'bootstrap-deps'),port=55775,url='http://127.0.0.1:'+port;
  assert.ok(process.env.SystemRoot);
  const netstat=path.join(process.env.SystemRoot,'System32','netstat.exe');
  const native=require('./netstat-inspect.cjs');
  let child,stopped=false,exitCategory='not-started';
  const inspect=mode=>{
    const r=spawnSync(netstat,['-a','-n','-o'],{encoding:'utf8',timeout:10000,windowsHide:true,env:{SystemRoot:process.env.SystemRoot}});
    const diagnostic={mode,errorCode:r.error?(['ETIMEDOUT','ENOENT','EPERM','EACCES'].includes(r.error.code)?r.error.code:'other'):'none',exitStatus:r.status===null?'null':r.status===0?'zero':'nonzero',stdoutNonempty:typeof r.stdout==='string'&&r.stdout.length>0,stderrNonempty:typeof r.stderr==='string'&&r.stderr.length>0};
    const fail=token=>{onDiagnostic(diagnostic);onPhase(token);throw Error('Fixed inspector failure');};
    if(r.error)fail(r.error.code==='ETIMEDOUT'?'inspector-timeout':'inspector-spawn');
    if(r.status!==0)fail('inspector-nonzero');
    let value;try{value=native.inspect(native.parse(r.stdout),mode,child?.pid||0);}catch{fail('inspector-shape');}
    if(!value||Array.isArray(value)||typeof value!=='object'||Object.values(value).some(v=>typeof v!=='boolean'))fail('inspector-shape');
    if(mode==='post'){let absent=false;try{process.kill(child.pid,0);}catch(error){if(error.code==='ESRCH')absent=true;else fail('inspector-false');}value.processGone=absent;}
    if(Object.values(value).some(v=>v!==true))fail('inspector-false');
    return value;
  };
  const requireTrue=result=>{assert.ok(Object.values(result).every(v=>v===true));return result;};
  const env={SystemRoot:process.env.SystemRoot,windir:process.env.SystemRoot,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TEMP:home,TMP:home,PATH:path.dirname(process.execPath),DATABASE_URL:databaseUrl,JWT_SECRET:jwt,HMS_PUBLIC_DEMO:'true',HMS_QUALIFICATION_MODE:'false',HMS_RATE_LIMIT_IDENTITY:'',HMS_LOCAL_DEMO_LOOPBACK:'true',PORT:String(port),PRISMA_QUERY_ENGINE_LIBRARY:path.join(base,'query_engine.dll.node'),PRISMA_SCHEMA_ENGINE_BINARY:path.join(base,'schema-engine.exe')};
  const deadline=Date.now()+360000;
  const timer=setTimeout(()=>{if(child&&child.exitCode===null)child.kill();},360000);timer.unref();
  const ensureTime=()=>assert.ok(Date.now()<deadline,'Bootstrap deadline');
  const stop=async(reportPhase=true)=>{
    if(!child||stopped)return;
    if(reportPhase)onPhase('main-terminate');
    if(child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill();await Promise.race([exit,new Promise((_,reject)=>setTimeout(()=>reject(Error('Stop deadline')),10000).unref())]);}
    requireTrue(inspect('post'));stopped=true;
  };
  try{
    onPhase('main-prepare');const layout=JSON.parse(fs.readFileSync(path.join(base,'bootstrap-layout.json'),'utf8'));
    assert.equal(layout.rootDirOnlyChange,true);assert.equal(layout.noStrayTypescript,true);
    onPhase('main-config');assert.equal(JSON.parse(fs.readFileSync(path.join(cwd,'package.json'),'utf8')).scripts['start:prod'],'node dist/src/main.js');
    onPhase('main-path');assert.ok(fs.existsSync(path.join(cwd,'dist','src','main.js')));assert.equal(fs.existsSync(path.join(cwd,'dist','main.js')),false);
    onPhase('main-port-pre');requireTrue(inspect('pre'));
    onPhase('main-launch');const out=fs.openSync(path.join(home,'main-private.log'),'w'),err=fs.openSync(path.join(home,'main-private.err'),'w');
    try{child=spawn(process.execPath,[path.join(cwd,'dist','src','main.js')],{cwd,env,stdio:['ignore',out,err],windowsHide:true});}finally{fs.closeSync(out);fs.closeSync(err);}
    let launchError=false;child.on('error',()=>{launchError=true;});
    child.on('exit',(_code,signal)=>{exitCategory=signal?'signal':'exit-other';});
    exitCategory='running';onPhase('main-health');
    let health=false;const startDeadline=Date.now()+30000;
    while(Date.now()<startDeadline){ensureTime();assert.ok(!launchError&&child.exitCode===null&&child.signalCode===null,'Main early exit');try{const r=await fetch(url+'/api/v1/health',{signal:AbortSignal.timeout(1500)});if(r.status===200){assert.deepEqual(await r.json(),{ok:true});health=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
    assert.equal(health,true);const listener=requireTrue(inspect('running'));
    onPhase('main-demo');ensureTime();const demo=await fetch(url+'/api/v1/demo/start',{method:'POST',headers:{'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)});assert.equal(demo.status,201);const session=await demo.json();assert.equal(typeof session.accessToken,'string');onToken(session.accessToken);assert.equal(session.user.role,'receptionist');
    onPhase('main-patients');ensureTime();const patients=await fetch(url+'/api/v1/patients',{headers:{Authorization:'Bearer '+session.accessToken},signal:AbortSignal.timeout(5000)});assert.equal(patients.status,200);
    process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(base,'browser-cache');
    ensureTime();const ui=await Promise.race([require('./ui-main.cjs')({home,onToken,onPhase,onScan,onUiDiagnostic}),new Promise((_,reject)=>setTimeout(()=>reject(Error('UI bounded deadline')),300000).unref())]);
    await stop();
    return {...layout,ui,inspector:'native-netstat',descendantInspection:'not-performed-native-inspector',health:true,dbEndpoint:true,listener,forcedStopVerified:true,mainGracefulClose:'not-applicable-no-signal-handlers',exitCategory,entry:'direct-pinned-node-main',npmWrapperExecuted:false,budgetSeconds:360};
  }finally{try{await stop(false);}finally{clearTimeout(timer);onBootstrapExit(exitCategory);}}
};
