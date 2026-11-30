// Pending lab queue pagination, real local PostgreSQL and the actual compiled HTTP app. Fictional rows only. No live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{PrismaClient}=require('@prisma/client');
const u=new URL(process.env.HMS_PRESULTS_DATABASE_URL??''),ci=process.env.HMS_PRESULTS_CI==='true';
assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);assert.match(u.pathname,/^\/hms_test_[a-z0-9_]+$/);
if(ci){assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(u.pathname,'/hms_test_presults');assert.equal(u.username,'hms_test');assert.equal(u.searchParams.has('options'),false);}
const artifacts=process.env.HMS_PRESULTS_ARTIFACTS??'/tmp';mkdirSync(artifacts,{recursive:true});
const owner=new PrismaClient({datasources:{db:{url:u.toString()}}});let app;
const report={scope:'Disposable actual HTTP patient test results pagination, fictional data only',mode:ci?'GitHub Actions dedicated empty database':'local disposable cluster',complete:false,checks:[],scriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),startedAt:new Date().toISOString()};
const ok=name=>{report.checks.push(name);console.log('ok',name)};
try{
 assert.equal((await owner.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length,0);
 const backend=fileURLToPath(new URL('../',import.meta.url)),password=randomBytes(24).toString('hex'),role='hms_runtime_presults';
 const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:{...process.env,DATABASE_URL:u.toString()},encoding:'utf8'});assert.equal(migration.status,0,migration.stderr);
 await owner.$executeRawUnsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT`);
 for(const sql of ['REVOKE CREATE ON SCHEMA public FROM PUBLIC',`GRANT USAGE ON SCHEMA public TO ${role}`,`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,`REVOKE ALL ON demo_workspaces FROM ${role}`,`GRANT SELECT ON demo_workspaces TO ${role}`,`REVOKE UPDATE,DELETE,TRUNCATE ON audit_logs FROM ${role}`,`GRANT EXECUTE ON FUNCTION hms_create_demo_workspace(text),hms_touch_demo_workspace(text),hms_demo_cleanup_fresh() TO ${role}`,`REVOKE ALL ON hms_cleanup_state FROM ${role}`])await owner.$executeRawUnsafe(sql);
 await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');
 const runtime=new URL(u);runtime.username=role;runtime.password=password;runtime.searchParams.delete('options');
 process.env.DATABASE_URL=runtime.toString();process.env.JWT_SECRET=randomBytes(32).toString('hex');process.env.HMS_PUBLIC_DEMO='true';process.env.HMS_QUALIFICATION_MODE='false';process.env.HMS_RATE_LIMIT_IDENTITY='';
 app=await require('../dist/src/app.factory.js').createApplication({logger:false});await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';
 const call=async(path,token,body,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const boot=await call('/demo/start',null,{});assert.equal(boot.status,201);const reception=boot.data.accessToken;
 const tok={};for(const r of ['doctor','lab_tech','admin'])tok[r]=(await call('/demo/role',reception,{role:r})).data.accessToken;
 const ws=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces'))[0].id;
 const patient=(await call('/patients?search=Fictional',reception)).data[0];assert.ok(patient);
 const encounter=await call('/encounters',tok.doctor,{patientId:patient.id,chiefComplaint:'Fictional lab page complaint',diagnosis:'Fictional lab page diagnosis'});assert.equal(encounter.status,201);
 const doctorId=(await owner.$queryRawUnsafe("SELECT id FROM users WHERE workspace_id=$1 AND role='doctor'::\"Role\" LIMIT 1",ws))[0].id;

 const patients=(await call('/patients?search=Fictional',reception)).data;const other=patients.find(p=>p.id!==patient.id);
 const page=(pid,cursor,token=tok.doctor)=>call('/patients/'+pid+'/test-results/page'+(cursor===undefined?'':'?cursor='+encodeURIComponent(cursor)),token);
 const insert=(id,completedAt,name,status='completed',pid=patient.id)=>owner.$executeRawUnsafe('INSERT INTO test_orders(id,patient_id,encounter_id,ordered_by,test_type,test_name,status,ordered_at,completed_at,result,workspace_id) VALUES($1,$2,$3,$4,\'lab\'::"TestType",$5,$6::"TestOrderStatus",$7::timestamp,$8::timestamp,$9,$10)',id,pid,encounter.data.id,doctorId,name,status,'2026-10-01T00:00:00.000',status==='completed'?completedAt:null,status==='completed'?'Fictional result':null,ws);
 const clear=()=>owner.$executeRawUnsafe('DELETE FROM test_orders WHERE workspace_id=$1',ws);
 const expectedIds=async pid=>(await owner.$queryRawUnsafe("SELECT id FROM test_orders WHERE workspace_id=$1 AND patient_id=$2 AND status='completed'::\"TestOrderStatus\" ORDER BY completed_at DESC, id DESC",ws,pid)).map(x=>x.id);
 const traverse=async(pid=patient.id)=>{const ids=[],sizes=[],totals=new Set();let cursor,pages=0;do{const r=await page(pid,cursor);assert.equal(r.status,200);assert.deepEqual(Object.keys(r.data).sort(),['hasMore','items','nextCursor','resultsTotal']);assert.ok(r.data.items.length<=20);assert.equal(r.data.hasMore,r.data.nextCursor!==null);ids.push(...r.data.items.map(x=>x.id));sizes.push(r.data.items.length);totals.add(r.data.resultsTotal);cursor=r.data.nextCursor??undefined;pages++;assert.ok(pages<10)}while(cursor!==undefined);return{ids,sizes,totals:[...totals]};};
 const idFor=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
 for(const count of [0,1,20,21,40,41,45]){
  await clear();
  for(let i=0;i<count;i++)await insert(idFor(i),new Date(Date.UTC(2026,10,1,0,0,i)).toISOString().slice(0,23),'Fictional result '+i);
  await insert(idFor(800),'2026-11-05T00:00:00.000','Fictional pending-not-shown','pending');await insert(idFor(801),'2026-11-05T00:00:00.000','Fictional cancelled-not-shown','cancelled');
  if(other)await insert(idFor(802),'2026-11-06T00:00:00.000','Fictional other patient','completed',other.id);
  const t=await traverse(),want=await expectedIds(patient.id);
  assert.deepEqual(t.ids,want);assert.equal(new Set(t.ids).size,count);assert.deepEqual(t.totals,[count]);
  assert.deepEqual(t.sizes,count===0?[0]:Array.from({length:Math.ceil(count/20)},(_,i)=>Math.min(20,count-i*20)));
  const legacy=await call('/patients/'+patient.id+'/test-results',tok.doctor);assert.equal(legacy.status,200);assert.ok(Array.isArray(legacy.data));assert.deepEqual(legacy.data.map(x=>x.id),want);
 }
 ok('0/1/20/21/40/41/45 completed results: complete newest-first traversal, only this patient and only completed rows, hasMore/nextCursor consistent, total equals count, legacy array route unchanged and equal');
 await clear();const tie='2026-11-02T00:00:00.000';const tieIds=[];for(let i=0;i<30;i++){const id=randomUUID();tieIds.push(id);await insert(id,tie,'Fictional tie '+i)}
 const tied=await traverse();assert.deepEqual(tied.ids,[...tieIds].sort().reverse());assert.deepEqual(tied.ids,await expectedIds(patient.id));ok('30 results sharing one timestamp page without loss or duplicate (compound completed_at,id descending keyset)');
 await clear();for(let i=0;i<45;i++)await insert(idFor(100+i),new Date(Date.UTC(2026,10,3,0,0,i)).toISOString().slice(0,23),'Fictional live '+i);
 const first=await page(patient.id);assert.equal(first.data.items.length,20);const cursor=first.data.nextCursor;
 await insert(idFor(900),'2026-11-04T00:00:00.000','Fictional completed after first page (newest)');
 const second=await page(patient.id,cursor);assert.equal(second.status,200);const rest=[...second.data.items];let c2=second.data.nextCursor;while(c2){const r=await page(patient.id,c2);rest.push(...r.data.items);c2=r.data.nextCursor}
 const restIds=rest.map(x=>x.id);assert.ok(!restIds.includes(idFor(900)));assert.equal(new Set([...first.data.items.map(x=>x.id),...restIds]).size,45);
 const fresh=await traverse();assert.equal(fresh.ids[0],idFor(900));assert.deepEqual(fresh.totals,[46]);assert.deepEqual(fresh.ids,await expectedIds(patient.id));
 ok('a result completed between pages sorts newest-first, is not duplicated or lost on later pages, and a fresh first-page read shows it with total 46');
 const good=first.data.nextCursor;
 assert.equal((await page(patient.id,'bogus')).status,400);assert.equal((await page(patient.id,good+'x')).status,400);
 if(other){assert.equal((await page(other.id,good)).status,400);}
 const bad=await page(patient.id,'bogus');assert.equal(bad.data.error.code,'PATIENT_RESULTS_INVALID_CURSOR');assert.equal(JSON.stringify(bad.data).includes('bogus'),false);
 assert.equal((await page(patient.id,undefined,reception)).status,403);
 for(const role of ['lab_tech','admin'])assert.equal((await page(patient.id,undefined,tok[role])).status,200);
 ok('bogus, tampered and other-patient cursors 400 without echo, receptionist 403, doctor, lab_tech and admin allowed');
 await clear();for(let i=0;i<21;i++)await insert(idFor(200+i),new Date(Date.UTC(2026,10,6,0,0,i)).toISOString().slice(0,23),'Fictional parity '+i);
 await owner.$executeRawUnsafe('INSERT INTO test_orders(id,patient_id,encounter_id,ordered_by,test_type,test_name,status,ordered_at,completed_at,result,workspace_id) VALUES($1,$2,$3,$4,\'lab\'::"TestType",$5,\'completed\'::"TestOrderStatus",$6::timestamp,NULL,$7,$8)',idFor(299),patient.id,encounter.data.id,doctorId,'Fictional legacy completed without completed_at','2026-10-01T00:00:00.000','Fictional legacy result',ws);
 const lp=await traverse();const oldRoute=(await call('/patients/'+patient.id+'/test-results',tok.doctor)).data;
 assert.deepEqual(lp.totals,[22]);assert.equal(lp.ids.length,22);assert.ok(lp.ids.includes(idFor(299)),'legacy completed row without completed_at is not hidden');assert.deepEqual([...lp.ids].sort(),oldRoute.map(x=>x.id).sort());assert.equal(lp.ids[lp.ids.length-1],idFor(299));
 const lastPage=await page(patient.id,(await page(patient.id)).data.nextCursor);assert.equal(lastPage.data.items.some(x=>x.id===idFor(299)&&x.completedAt===null&&typeof x.orderedAt==='string'),true);
 ok('a legacy completed row with null completed_at stays visible in the paged route (sorted by ordered_at, total 22) and the page set equals the old array set');
 if(process.env.HMS_PRESULTS_BROWSER==='true'){
  const {chromium}=await import('../../frontend/node_modules/playwright/index.mjs');
  await clear();for(let i=0;i<45;i++)await insert(idFor(400+i),new Date(Date.UTC(2026,10,7,0,0,i)).toISOString().slice(0,23),'Fictional browser result '+String(i).padStart(2,'0'));
  const origin=base.replace('/api/v1',''),browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.HMS_BROWSER_EXECUTABLE??'/usr/bin/google-chrome'}),errors=[];
  try{
   const open=async(locale,pid=patient.id)=>{const context=await browser.newContext({viewport:{width:1100,height:900},locale:locale==='ar'?'ar':'en-US'}),p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/login');await p.evaluate(({token,user,locale})=>{localStorage.setItem('hms_token',token);localStorage.setItem('hms_user',JSON.stringify({userId:user.id,username:user.username,role:'doctor'}));localStorage.setItem('hms_demo','true');localStorage.setItem('hms_locale',locale);},{token:tok.doctor,user:boot.data.user,locale});await p.goto(origin+'/patients/'+pid);return {context,p}};
   const {context,p}=await open('en');const rows=()=>p.getByText(/^Fictional browser result \d\d \(/).count();
   await p.getByText('Showing 20 of 45 results.').waitFor();assert.equal(await rows(),20);await p.getByText('Live list. Results completed after you opened it may appear only after you refresh the list.').waitFor();await p.screenshot({path:artifacts+'/presults-1.png',fullPage:true});
   await p.getByRole('button',{name:'Load more results',exact:true}).click();await p.getByText('Showing 40 of 45 results.').waitFor();assert.equal(await rows(),40);
   await p.getByRole('button',{name:'Load more results',exact:true}).click();await p.getByText('Showing 45 of 45 results.').waitFor();assert.equal(await rows(),45);assert.equal(await p.getByRole('button',{name:'Load more results',exact:true}).count(),0);
   for(let i=0;i<45;i++)assert.equal(await p.getByText('Fictional browser result '+String(i).padStart(2,'0')+' (').count(),1);
   await p.screenshot({path:artifacts+'/presults-all.png',fullPage:true});
   await insert(idFor(990),'2026-11-08T00:00:00.000','Fictional browser newest');assert.equal(await p.getByText('Fictional browser newest (').count(),0);
   await p.getByRole('button',{name:'Refresh results',exact:true}).click();await p.getByText('Showing 20 of 46 results.').waitFor();assert.equal(await p.getByText('Fictional browser newest (').count(),1);await p.screenshot({path:artifacts+'/presults-refreshed.png',fullPage:true});
   await context.close();
   const ar=await open('ar');await ar.p.getByText('المعروض 20 من 46 نتيجة.').waitFor();await ar.p.getByRole('button',{name:'عرض المزيد من النتائج',exact:true}).waitFor();await ar.p.getByText('قائمة مباشرة. قد تظهر النتائج المكتملة بعد فتحها فقط بعد تحديث القائمة.').waitFor();await ar.p.screenshot({path:artifacts+'/presults-ar.png',fullPage:true});await ar.context.close();
   const err=await open('en');let fail=true;await err.p.route('**/api/v1/patients/*/test-results/page?cursor=*',route=>fail?route.fulfill({status:500,contentType:'application/json',body:'{"error":{"code":"X","message":"x","details":[]}}'}):route.continue());
   await err.p.getByText('Showing 20 of 46 results.').waitFor();await err.p.getByRole('button',{name:'Load more results',exact:true}).click();await err.p.getByText('Results could not be loaded. Some results may be missing.').waitFor();await err.p.getByText('Showing 20 of 46 results.').waitFor();await err.p.screenshot({path:artifacts+'/presults-error.png',fullPage:true});
   fail=false;await err.p.getByRole('button',{name:'Load more results',exact:true}).click();await err.p.getByText('Showing 40 of 46 results.').waitFor();await err.p.setViewportSize({width:390,height:844});await err.p.getByRole('button',{name:'Refresh results',exact:true}).waitFor();await err.p.screenshot({path:artifacts+'/presults-390.png',fullPage:true});await err.context.close();
   const first=await open('en');await first.p.route('**/api/v1/patients/*/test-results/page',route=>route.fulfill({status:500,contentType:'application/json',body:'{"error":{"code":"X","message":"x","details":[]}}'}));await first.p.reload();await first.p.getByText('Results could not be loaded. Some results may be missing.').waitFor();assert.equal(await first.p.getByText(/^Fictional browser result/).count(),0);await first.p.screenshot({path:artifacts+'/presults-first-error.png',fullPage:true});await first.context.close();
   await clear();
   const zero=await open('en');await zero.p.waitForTimeout(2000);assert.equal(await zero.p.getByText('Lab and radiology results').count(),0);assert.equal(await zero.p.getByRole('button',{name:'Load more results',exact:true}).count(),0);await zero.p.screenshot({path:artifacts+'/presults-zero.png',fullPage:true});await zero.context.close();
   await insert(idFor(299),null,'Fictional legacy visible','completed');
   const legacy=await open('en');await legacy.p.getByText('Showing 1 of 1 results.').waitFor();await legacy.p.getByText('Fictional legacy visible (').waitFor();assert.equal(await legacy.p.getByText('Invalid Date').count(),0);await legacy.p.getByText(/\(order date\)/).waitFor();assert.equal(await legacy.p.getByText(/\(order date\)/).count(),1);await legacy.p.screenshot({path:artifacts+'/presults-legacy.png',fullPage:true});await legacy.context.close();
   assert.deepEqual(errors,[]);
  }finally{await browser.close()}
  ok('browser: 45 results show 20 of 45 with Load more to 40 then all 45 once each; a newer result is hidden until Refresh results (20 of 46); Arabic status, Load more and live note; page-2 failure shows a warning and keeps 20 of 46 then recovers; first-page failure shows the warning and no rows; 390px view; zero results hides the section; a legacy row without completed_at shows its order date labelled (order date), never Invalid Date');
 }

 report.complete=true;
}catch(e){report.error=String(e.stack);console.error(report.error);process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();writeFileSync(artifacts+'/patient-results-page-report.json',JSON.stringify(report,null,2));await app?.close();await owner.$disconnect()}

