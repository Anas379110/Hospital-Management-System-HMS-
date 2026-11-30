// Opt-in demo sample data, real local PostgreSQL and the actual compiled HTTP app. Fictional rows only. No live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{PrismaClient}=require('@prisma/client');
const u=new URL(process.env.HMS_DEMOSAMPLE_DATABASE_URL??''),ci=process.env.HMS_DEMOSAMPLE_CI==='true';
assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);assert.match(u.pathname,/^\/hms_test_[a-z0-9_]+$/);
if(ci){assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(u.pathname,'/hms_test_demosample');assert.equal(u.username,'hms_test');assert.equal(u.searchParams.has('options'),false);}
const artifacts=process.env.HMS_DEMOSAMPLE_ARTIFACTS??'/tmp';mkdirSync(artifacts,{recursive:true});
const owner=new PrismaClient({datasources:{db:{url:u.toString()}}});let app;
const report={scope:'Disposable actual HTTP demo sample clinical data, fictional data only',mode:ci?'GitHub Actions dedicated empty database':'local disposable cluster',complete:false,checks:[],scriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),startedAt:new Date().toISOString()};
const ok=name=>{report.checks.push(name);console.log('ok',name)};
try{
 assert.equal((await owner.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length,0);
 const backend=fileURLToPath(new URL('../',import.meta.url)),password=randomBytes(24).toString('hex'),role='hms_runtime_demosample';
 const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:{...process.env,DATABASE_URL:u.toString()},encoding:'utf8'});assert.equal(migration.status,0,migration.stderr);
 await owner.$executeRawUnsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT`);
 for(const sql of ['REVOKE CREATE ON SCHEMA public FROM PUBLIC',`GRANT USAGE ON SCHEMA public TO ${role}`,`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,`REVOKE ALL ON demo_workspaces FROM ${role}`,`GRANT SELECT ON demo_workspaces TO ${role}`,`REVOKE UPDATE,DELETE,TRUNCATE ON audit_logs FROM ${role}`,`GRANT EXECUTE ON FUNCTION hms_create_demo_workspace(text),hms_touch_demo_workspace(text),hms_demo_cleanup_fresh() TO ${role}`,`REVOKE ALL ON hms_cleanup_state FROM ${role}`])await owner.$executeRawUnsafe(sql);
 await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');
 const runtime=new URL(u);runtime.username=role;runtime.password=password;runtime.searchParams.delete('options');
 process.env.DATABASE_URL=runtime.toString();process.env.JWT_SECRET=randomBytes(32).toString('hex');process.env.HMS_PUBLIC_DEMO='true';process.env.HMS_QUALIFICATION_MODE='false';process.env.HMS_RATE_LIMIT_IDENTITY='';
 app=await require('../dist/src/app.factory.js').createApplication({logger:false});await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';
 const call=async(path,token,body,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const boot=await call('/demo/start',null,{});assert.equal(boot.status,201);const reception=boot.data.accessToken;
 const tok={};for(const r of ['doctor','lab_tech','admin','pharmacist'])tok[r]=(await call('/demo/role',reception,{role:r})).data.accessToken;
 const ws=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces'))[0].id;
 const count=async(t,w=ws)=>Number((await owner.$queryRawUnsafe(`SELECT count(*)::int AS c FROM ${t} WHERE workspace_id=$1`,w))[0].c);
 const before={patients:await count('patients'),orders:await count('test_orders'),meds:await count('medications')};assert.equal(before.patients,1);assert.equal(before.orders,0);
 const denied=await call('/demo/sample-data',reception,{},'POST');assert.equal(denied.status,403);assert.equal(await count('patients'),1);ok('receptionist cannot load sample data (403), nothing written');
 const anon=await call('/demo/sample-data',null,{},'POST');assert.equal(anon.status,401);ok('unauthenticated request is refused (401)');
 const early=await call('/patients',reception,{fullName:'Fictional Early Visitor',dateOfBirth:'1990-01-01',gender:'male',phone:'0555000111'});assert.equal(early.status,201);assert.equal(early.data.mrn,'HMS-000002');assert.equal(await count('patients'),2);
 const [a,b]=await Promise.all([call('/demo/sample-data',tok.admin,{},'POST'),call('/demo/sample-data',tok.admin,{},'POST')]);
 assert.deepEqual([a.status,b.status],[201,201]);assert.deepEqual([a.data.created,b.data.created].sort(),[false,true]);
 const mrns=(await owner.$queryRawUnsafe('SELECT mrn FROM patients WHERE workspace_id=$1 ORDER BY mrn',ws)).map(r=>r.mrn);assert.deepEqual(mrns,['HMS-000001','HMS-000002','HMS-000003','HMS-000004','HMS-000005','HMS-000006','HMS-000007','HMS-000008']);
 ok('a patient registered first took HMS-000002; two simultaneous loads give one created:true and one created:false, no 500, and the six sample patients take HMS-000003 to HMS-000008');
 const first={status:201,data:{created:true}};
 assert.equal(await count('patients'),8);assert.equal(await count('test_orders'),28);assert.equal(await count('appointments'),3);assert.equal(await count('encounters'),6);assert.equal(await count('prescriptions'),4);assert.equal(await count('medications'),before.meds+4);
 ok('admin load creates fictional patients, appointments, encounters, prescriptions, medications and test orders');
 const second=await call('/demo/sample-data',tok.admin,{},'POST');assert.equal(second.status,201);assert.equal(second.data.created,false);assert.equal(await count('patients'),8);assert.equal(await count('test_orders'),28);ok('second load is idempotent, no duplicates');
 const names=(await owner.$queryRawUnsafe('SELECT full_name FROM patients WHERE workspace_id=$1',ws)).map(r=>r.full_name);assert.ok(names.every(n=>n.startsWith('Fictional')));ok('every patient name is fictional');
 const found=(await call('/patients?search=Layla',reception)).data;assert.equal(found.length,1);
 const p1=await call('/patients/'+found[0].id+'/test-results/page',tok.doctor);assert.equal(p1.status,200);assert.equal(p1.data.items.length,20);assert.equal(p1.data.hasMore,true);assert.equal(p1.data.resultsTotal,25);
 const p2=await call('/patients/'+found[0].id+'/test-results/page?cursor='+encodeURIComponent(p1.data.nextCursor),tok.doctor);assert.equal(p2.status,200);assert.equal(p2.data.items.length,5);assert.equal(p2.data.hasMore,false);ok('sample patient shows 25 results as 20 then 5 through the paging API');
 const pend=await call('/test-orders/pending/page',tok.lab_tech);assert.equal(pend.status,200);assert.equal(pend.data.items.length,3);ok('lab technician sees 3 pending sample orders');
 const rx=await call('/prescriptions/pending/page',tok.pharmacist);assert.equal(rx.status,200);assert.equal(rx.data.items.length,4);ok('pharmacist sees 4 pending sample prescriptions');
 const ms=await call('/medications/search?search=Fictional',tok.pharmacist);assert.equal(ms.status,200);assert.ok(ms.data.items.length>=5);ok('pharmacist medication search finds fictional medicines');
 const boot2=await call('/demo/start',null,{});assert.equal(boot2.status,201);const ws2=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces WHERE id<>$1',ws))[0].id;assert.equal(await count('patients',ws2),1);assert.equal(await count('test_orders',ws2),0);assert.equal(await count('patients'),8);ok('another workspace stays unseeded and the first keeps its own rows');
 if(process.env.HMS_DEMOSAMPLE_BROWSER==='true'){
  const {chromium}=await import('../../frontend/node_modules/playwright/index.mjs');
  const origin=base.replace('/api/v1',''),browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.HMS_BROWSER_EXECUTABLE??'/usr/bin/google-chrome'}),errors=[];
  try{
   const reception2=boot2.data.accessToken,admin2=(await call('/demo/role',reception2,{role:'admin'})).data,doctor2=(await call('/demo/role',reception2,{role:'doctor'})).data;
   const open=async(locale,auth,path)=>{const context=await browser.newContext({viewport:{width:1100,height:900},locale:locale==='ar'?'ar':'en-US'}),p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/login');await p.evaluate(({token,user,locale})=>{localStorage.setItem('hms_token',token);localStorage.setItem('hms_user',JSON.stringify({userId:user.id,username:user.username,role:user.role}));localStorage.setItem('hms_demo','true');localStorage.setItem('hms_locale',locale);},{token:auth.accessToken,user:auth.user,locale});await p.goto(origin+path);return {context,p}};
   const rec=await open('en',{accessToken:reception2,user:boot2.data.user},'/appointments');await rec.p.waitForTimeout(1500);assert.equal(await rec.p.getByRole('button',{name:'Load sample clinical data'}).count(),0);await rec.context.close();
   const ar=await open('ar',admin2,'/appointments');await ar.p.getByRole('button',{name:'تحميل بيانات سريرية تجريبية'}).waitFor();await ar.p.screenshot({path:artifacts+'/demosample-ar.png',fullPage:true});await ar.context.close();
   const en=await open('en',admin2,'/appointments');const btn=en.p.getByRole('button',{name:'Load sample clinical data'});await btn.waitFor();await btn.click();await en.p.getByText(/Sample data loaded\./).waitFor();await en.p.screenshot({path:artifacts+'/demosample-en-loaded.png',fullPage:true});assert.equal(await count('patients',ws2),7);
   await btn.click();await en.p.getByText('Sample data is already loaded in this workspace.').waitFor();assert.equal(await count('patients',ws2),7);await en.context.close();
   const found2=(await call('/patients?search=Layla',doctor2.accessToken)).data[0];assert.ok(found2);
   const doc=await open('en',doctor2,'/patients/'+found2.id);await doc.p.getByText('Showing 20 of 25 results.').waitFor();await doc.p.getByRole('button',{name:'Load more results',exact:true}).click();await doc.p.getByText('Showing 25 of 25 results.').waitFor();await doc.p.screenshot({path:artifacts+'/demosample-doctor-results.png',fullPage:true});await doc.context.close();
  }finally{await browser.close()}
  assert.deepEqual(errors,[]);
  ok('browser: receptionist does not see the button, admin sees it in Arabic and English, loading shows the success message and a second click reports already loaded, and the doctor sees 20 of 25 results then Load more to 25 of 25');
 }
 report.complete=true;
}catch(e){report.error=String(e.stack);console.error(report.error);process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();writeFileSync(artifacts+'/demo-sample-data-report.json',JSON.stringify(report,null,2));await app?.close();await owner.$disconnect()}
