// Pending prescription queue pagination, real local PostgreSQL and the actual compiled HTTP app. Fictional rows only. No live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{PrismaClient}=require('@prisma/client');
const u=new URL(process.env.HMS_RXPAGE_DATABASE_URL??''),ci=process.env.HMS_RXPAGE_CI==='true';
assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);assert.match(u.pathname,/^\/hms_test_[a-z0-9_]+$/);
if(ci){assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(u.pathname,'/hms_test_rxpage');assert.equal(u.username,'hms_test');assert.equal(u.searchParams.has('options'),false);}
const artifacts=process.env.HMS_RXPAGE_ARTIFACTS??'/tmp';mkdirSync(artifacts,{recursive:true});
const owner=new PrismaClient({datasources:{db:{url:u.toString()}}});let app;
const report={scope:'Disposable actual HTTP pending prescription queue pagination, fictional data only',mode:ci?'GitHub Actions dedicated empty database':'local disposable cluster',complete:false,checks:[],scriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),startedAt:new Date().toISOString()};
const ok=name=>{report.checks.push(name);console.log('ok',name)};
try{
 assert.equal((await owner.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length,0);
 const backend=fileURLToPath(new URL('../',import.meta.url)),password=randomBytes(24).toString('hex'),role='hms_runtime_rxpage';
 const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:{...process.env,DATABASE_URL:u.toString()},encoding:'utf8'});assert.equal(migration.status,0,migration.stderr);
 await owner.$executeRawUnsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT`);
 for(const sql of ['REVOKE CREATE ON SCHEMA public FROM PUBLIC',`GRANT USAGE ON SCHEMA public TO ${role}`,`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,`REVOKE ALL ON demo_workspaces FROM ${role}`,`GRANT SELECT ON demo_workspaces TO ${role}`,`REVOKE UPDATE,DELETE,TRUNCATE ON audit_logs FROM ${role}`,`GRANT EXECUTE ON FUNCTION hms_create_demo_workspace(text),hms_touch_demo_workspace(text),hms_demo_cleanup_fresh() TO ${role}`,`REVOKE ALL ON hms_cleanup_state FROM ${role}`])await owner.$executeRawUnsafe(sql);
 await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');
 const runtime=new URL(u);runtime.username=role;runtime.password=password;runtime.searchParams.delete('options');
 process.env.DATABASE_URL=runtime.toString();process.env.JWT_SECRET=randomBytes(32).toString('hex');process.env.HMS_PUBLIC_DEMO='true';process.env.HMS_QUALIFICATION_MODE='false';process.env.HMS_RATE_LIMIT_IDENTITY='';
 app=await require('../dist/src/app.factory.js').createApplication({logger:false});await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';
 const call=async(path,token,body,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const boot=await call('/demo/start',null,{});assert.equal(boot.status,201);const reception=boot.data.accessToken;
 const tok={};for(const r of ['doctor','pharmacist','admin','lab_tech'])tok[r]=(await call('/demo/role',reception,{role:r})).data.accessToken;
 const ws=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces'))[0].id;
 const patient=(await call('/patients?search=Fictional',reception)).data[0];assert.ok(patient);
 const encounter=await call('/encounters',tok.doctor,{patientId:patient.id,chiefComplaint:'Fictional prescription page complaint',diagnosis:'Fictional prescription page diagnosis'});assert.equal(encounter.status,201);
 const doctorId=(await owner.$queryRawUnsafe("SELECT id FROM users WHERE workspace_id=$1 AND role='doctor'::\"Role\" LIMIT 1",ws))[0].id;
 const meds=await call('/medications',tok.pharmacist);assert.equal(meds.status,200);assert.ok(meds.data.length>0);const med={data:meds.data[0]};await owner.$executeRawUnsafe('UPDATE medications SET current_stock=1000 WHERE id=$1',med.data.id);
 const page=(cursor,token=tok.pharmacist)=>call('/prescriptions/pending/page'+(cursor===undefined?'':'?cursor='+encodeURIComponent(cursor)),token);
 const insert=async(id,createdAt,name,status='pending',workspace=ws)=>owner.$executeRawUnsafe('INSERT INTO prescriptions(id,encounter_id,medication_name,dosage,duration,status,created_at,workspace_id) VALUES($1,$2,$3,\'Fictional dose\',\'Fictional duration\',$4::"PrescriptionStatus",$5::timestamp,$6)',id,encounter.data.id,name,status,createdAt,workspace);
 const clear=()=>owner.$executeRawUnsafe('DELETE FROM prescriptions WHERE workspace_id=$1',ws);
 const expectedIds=async()=>(await owner.$queryRawUnsafe("SELECT id FROM prescriptions WHERE workspace_id=$1 AND status='pending'::\"PrescriptionStatus\" ORDER BY created_at ASC, id ASC",ws)).map(x=>x.id);
 const traverse=async()=>{const ids=[],sizes=[],totals=new Set();let cursor,pages=0;do{const r=await page(cursor);assert.equal(r.status,200);assert.deepEqual(Object.keys(r.data).sort(),['hasMore','items','nextCursor','pendingTotal']);assert.ok(r.data.items.length<=20);assert.equal(r.data.hasMore,r.data.nextCursor!==null);for(const it of r.data.items){assert.deepEqual(Object.keys(it.encounter.patient).sort(),['fullName','mrn']);assert.deepEqual(Object.keys(it.encounter.doctor),['fullName']);}ids.push(...r.data.items.map(x=>x.id));sizes.push(r.data.items.length);totals.add(r.data.pendingTotal);cursor=r.data.nextCursor??undefined;pages++;assert.ok(pages<10)}while(cursor!==undefined);return{ids,sizes,totals:[...totals]};};
 const idFor=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
 // 1. boundaries
 for(const count of [0,1,20,21,40,41,45]){
  await clear();
  for(let i=0;i<count;i++)await insert(idFor(i),new Date(Date.UTC(2026,10,1,0,0,i)).toISOString().slice(0,23),'Fictional queue '+i);
  const t=await traverse(),want=await expectedIds();
  assert.deepEqual(t.ids,want);assert.equal(new Set(t.ids).size,count);assert.deepEqual(t.totals,[count]);
  assert.deepEqual(t.sizes,count===0?[0]:Array.from({length:Math.ceil(count/20)},(_,i)=>Math.min(20,count-i*20)));
  const legacy=await call('/prescriptions/pending',tok.pharmacist);assert.equal(legacy.status,200);assert.ok(Array.isArray(legacy.data));assert.equal(legacy.data.length,count);
 }
 ok('0/1/20/21/40/41/45 pending rows: complete ordered traversal, hasMore/nextCursor consistent, total equals row count, legacy array still returns every row (no truncation)');
 // 2. equal timestamps across the page boundary keep compound order
 await clear();const tie='2026-11-02T00:00:00.000';const tieIds=[];for(let i=0;i<30;i++){const id=randomUUID();tieIds.push(id);await insert(id,tie,'Fictional tie '+i)}
 const tied=await traverse();assert.deepEqual(tied.ids,[...tieIds].sort());assert.deepEqual(tied.ids,await expectedIds());assert.equal(new Set(tied.ids).size,30);ok('30 rows sharing one timestamp page without loss or duplicate (compound created_at,id keyset)');
 // 3. concurrent changes between pages
 await clear();for(let i=0;i<45;i++)await insert(idFor(100+i),new Date(Date.UTC(2026,10,3,0,0,i)).toISOString().slice(0,23),'Fictional live '+i);
 const first=await page();assert.equal(first.data.items.length,20);const cursor=first.data.nextCursor;
 await insert(idFor(900),'2026-11-03T00:00:00.000','Fictional inserted before cursor');await insert(idFor(901),'2026-11-03T01:00:00.000','Fictional inserted after cursor');
 const completed=first.data.items[0].id;const done=await call('/prescriptions/'+completed+'/dispense',tok.pharmacist,{medicationId:med.data.id,quantityDispensed:1});assert.equal(done.status,201,JSON.stringify(done.data));
 const second=await page(cursor);assert.equal(second.status,200);const rest=[...second.data.items];let c2=second.data.nextCursor;while(c2){const r=await page(c2);rest.push(...r.data.items);c2=r.data.nextCursor}
 const restIds=rest.map(x=>x.id);assert.ok(restIds.includes(idFor(901)),'row inserted after the boundary appears');assert.ok(!restIds.includes(idFor(900)),'row inserted before the boundary is not on later pages (live read)');assert.ok(!restIds.includes(completed));assert.equal(new Set(restIds).size,restIds.length);
 const fresh=await traverse();assert.ok(fresh.ids.includes(idFor(900))&&fresh.ids.includes(idFor(901))&&!fresh.ids.includes(completed));assert.deepEqual(fresh.totals,[46]);assert.deepEqual(fresh.ids,await expectedIds());
 ok('inserts and a dispense between pages: later row appears, dispensed row leaves, no duplicate, a fresh first-page read shows the earlier insert and total 46');
 // 4. cursor tamper, query forms, workspace isolation
 const bad=['!!!','x'.repeat(1025),Buffer.from('{"v":1}').toString('base64url'),Buffer.from('not json').toString('base64url'),cursor+'=',cursor.slice(0,-3)];
 for(const b of bad){const r=await page(b);assert.equal(r.status,400,b.slice(0,20));assert.equal(r.data.error.code,'RX_PENDING_INVALID_CURSOR');assert.ok(!JSON.stringify(r.data).includes(b.slice(0,30))||b.length<8)}
 assert.equal((await call('/prescriptions/pending/page?cursor=a&cursor=b',tok.pharmacist)).status,400);
 assert.equal((await call('/prescriptions/pending/page?cursor=',tok.pharmacist)).status,400);
 const decoded=JSON.parse(Buffer.from(cursor,'base64url').toString());decoded.i=idFor(1);const forgedBoundary=Buffer.from(JSON.stringify(decoded)).toString('base64url');assert.equal(forgedBoundary===cursor,false);
 const stillValid=await page(forgedBoundary);assert.equal(stillValid.status,200);// binding is a correctness check, not a secret; the boundary is data inside the same workspace
 ok('malformed, truncated, padded, oversized, repeated and empty cursors return 400 RX_PENDING_INVALID_CURSOR without echo');
 const second_ws=await call('/demo/start',null,{});assert.equal(second_ws.status,201);const otherTech=(await call('/demo/role',second_ws.data.accessToken,{role:'pharmacist'})).data.accessToken;
 assert.equal((await page(cursor,otherTech)).status,400);
 const ws2=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces WHERE id<>$1',ws))[0].id;const forged=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(cursor,'base64url').toString()),b:createHash('sha256').update(JSON.stringify(['hms.rx-pending',1,['demo',ws2]])).digest('hex')})).toString('base64url');
 const leak=await page(forged,otherTech);assert.equal(leak.status,200);assert.equal(leak.data.items.length,0);assert.equal(leak.data.pendingTotal,0);assert.equal((await call('/prescriptions/pending',otherTech)).data.length,0);
 ok('cursor from one demo workspace is rejected in another; even a forged binding returns zero rows and total 0 (RLS isolation)');
 // 5. roles and auth
 assert.equal((await page(undefined,tok.doctor)).status,403);assert.equal((await page(undefined,tok.lab_tech)).status,403);assert.equal((await page(undefined,reception)).status,403);assert.equal((await page(undefined,tok.admin)).status,200);assert.equal((await page(undefined,tok.pharmacist)).status,200);assert.equal((await page(undefined,null)).status,401);
 ok('admin and pharmacist allowed, doctor, receptionist and lab_tech 403, anonymous 401');

 // 6. UI: Load more, shown-of-total, no silent truncation, error visibility, Arabic strings (optional, needs Chrome and built frontend)
 if(process.env.HMS_RXPAGE_BROWSER==='true'){
  const {chromium}=await import('../../frontend/node_modules/playwright/index.mjs');
  await clear();for(let i=0;i<45;i++)await insert(idFor(300+i),new Date(Date.UTC(2026,10,4,0,0,i)).toISOString().slice(0,23),'Fictional rx '+String(i).padStart(2,'0'));
  const origin=base.replace('/api/v1',''),browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.HMS_BROWSER_EXECUTABLE??'/usr/bin/google-chrome'}),errors=[];
  try{
   const dispenseDialog=async p=>{await p.getByRole('combobox',{name:'Inventory medication'}).click();await p.getByRole('option').first().click();await p.getByLabel('Quantity to dispense').fill('1');await p.getByRole('button',{name:'Confirm dispensing',exact:true}).click()};
   const open=async locale=>{const context=await browser.newContext({viewport:{width:1100,height:900},locale:locale==='ar'?'ar':'en-US'}),p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/login');await p.evaluate(({token,user,locale})=>{localStorage.setItem('hms_token',token);localStorage.setItem('hms_user',JSON.stringify({userId:user.id,username:user.username,role:'pharmacist'}));localStorage.setItem('hms_demo','true');localStorage.setItem('hms_locale',locale);},{token:tok.pharmacist,user:boot.data.user,locale});await p.goto(origin+'/pharmacy');return {context,p}};
   const {context,p}=await open('en');const rows=()=>p.getByRole('button',{name:'Dispense',exact:true}).count();
   await p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();assert.equal(await rows(),20);await p.getByText('More pending prescriptions are not shown yet.').waitFor();
   await p.screenshot({path:artifacts+'/rx-page-1.png',fullPage:true});
   await p.getByRole('button',{name:'Load more',exact:true}).click();await p.getByText('Showing 40 of 45 pending prescriptions.').waitFor();assert.equal(await rows(),40);
   await p.getByRole('button',{name:'Load more',exact:true}).click();await p.getByText('Showing 45 of 45 pending prescriptions.').waitFor();await p.getByText('All pending prescriptions are shown.').waitFor();assert.equal(await rows(),45);assert.equal(await p.getByRole('button',{name:'Load more',exact:true}).count(),0);
   for(let i=0;i<45;i++)assert.equal(await p.getByText('Fictional rx '+String(i).padStart(2,'0')+' —').count(),1);
   await p.screenshot({path:artifacts+'/rx-page-3.png',fullPage:true});
   await p.getByRole('button',{name:'Dispense',exact:true}).first().click();await dispenseDialog(p);
   await p.getByRole('dialog').waitFor({state:'hidden'});await p.getByText('Showing 44 of 44 pending prescriptions.').waitFor();assert.equal(await rows(),44);assert.equal(await p.getByText('Fictional queue 00',{exact:true}).count(),0);
   // earlier row inserted after the list was loaded: hidden until restart, then correct counts and Load more
   await insert(idFor(990),'2026-11-03T00:00:00.000','Fictional earlier rx');
   assert.equal(await p.getByText('Fictional earlier rx —').count(),0);await p.getByText('Live list. Prescriptions added after you opened it may appear only after you refresh the queue.').waitFor();
   await p.getByRole('button',{name:'Refresh queue',exact:true}).click();await p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();assert.equal(await rows(),20);assert.equal(await p.getByText('Fictional earlier rx —').count(),1);assert.equal(await p.getByText('Fictional queue 20',{exact:true}).count(),0);
   await p.getByRole('button',{name:'Load more',exact:true}).click();await p.getByText('Showing 40 of 45 pending prescriptions.').waitFor();await p.getByRole('button',{name:'Load more',exact:true}).click();await p.getByText('Showing 45 of 45 pending prescriptions.').waitFor();assert.equal(await rows(),45);
   await p.screenshot({path:artifacts+'/rx-page-refreshed.png',fullPage:true});
   await p.getByRole('button',{name:'Refresh queue',exact:true}).click();await p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();
   // a late row sorting before the stored boundary, then a completion: the invalidation refetch re-walks from page 1, so it appears without Refresh
   await insert(idFor(991),'2026-11-02T00:00:00.000','Fictional late rx');assert.equal(await p.getByText('Fictional late rx —').count(),0);
   await p.getByRole('button',{name:'Dispense',exact:true}).first().click();await dispenseDialog(p);await p.getByRole('dialog').waitFor({state:'hidden'});
   await p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();assert.equal(await rows(),20);assert.equal(await p.getByText('Fictional earlier rx —').count(),0);assert.equal(await p.getByText('Fictional late rx —').count(),1);await p.getByRole('button',{name:'Load more',exact:true}).waitFor();
   await context.close();
   const ar=await open('ar');await ar.p.getByText('المعروض 20 من 45 وصفة معلقة.').waitFor();await ar.p.getByRole('button',{name:'عرض المزيد',exact:true}).waitFor();await ar.p.screenshot({path:artifacts+'/rx-page-ar.png',fullPage:true});await ar.context.close();
   // page two failure must be visible, not a silently shorter queue
   const err=await open('en');let fail=true;await err.p.route('**/api/v1/prescriptions/pending/page?cursor=*',route=>fail?route.fulfill({status:500,contentType:'application/json',body:'{"error":{"code":"X","message":"x","details":[]}}'}):route.continue());
   await err.p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();await err.p.getByRole('button',{name:'Load more',exact:true}).click();await err.p.getByText('The pending prescription queue could not be loaded. Rows may be missing.').waitFor();await err.p.getByText('More pending prescriptions are not shown yet.').waitFor();await err.p.screenshot({path:artifacts+'/rx-page-error.png',fullPage:true});
   fail=false;await err.p.getByRole('button',{name:'Load more',exact:true}).click();await err.p.getByText('Showing 40 of 45 pending prescriptions.').waitFor();await err.p.setViewportSize({width:390,height:844});await err.p.getByRole('button',{name:'Refresh queue',exact:true}).scrollIntoViewIfNeeded();await err.p.screenshot({path:artifacts+'/rx-page-390.png',fullPage:true});await err.p.getByRole('button',{name:'Refresh queue',exact:true}).click();await err.p.getByText('Showing 20 of 45 pending prescriptions.').waitFor();await err.context.close();
   assert.deepEqual(errors,[]);
  }finally{await browser.close()}
  ok('browser: 45 rows show 20 of 45 with Load more, 40, then all 45 once each; dispensing a row through the dialog refreshes to 44 of 44; an earlier row inserted after load is hidden until Refresh queue, then 20 of 45 with Load more to 45, a late row sorting before the boundary appears after a dispense refetch without Refresh (20 of 45); Arabic strings; a failed second page shows an error and keeps hasMore visible, retry works');
 }
 report.complete=true;
}catch(e){report.error=String(e.stack);console.error(report.error);process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();writeFileSync(artifacts+'/rx-pending-page-report.json',JSON.stringify(report,null,2));await app?.close();await owner.$disconnect()}
