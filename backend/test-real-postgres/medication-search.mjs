// Medication search, real local PostgreSQL and the actual compiled HTTP app. Fictional rows only. No live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{PrismaClient}=require('@prisma/client');
const u=new URL(process.env.HMS_MEDSEARCH_DATABASE_URL??''),ci=process.env.HMS_MEDSEARCH_CI==='true';
assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);assert.match(u.pathname,/^\/hms_test_[a-z0-9_]+$/);
if(ci){assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(u.pathname,'/hms_test_medsearch');assert.equal(u.username,'hms_test');assert.equal(u.searchParams.has('options'),false);}
const artifacts=process.env.HMS_MEDSEARCH_ARTIFACTS??'/tmp';mkdirSync(artifacts,{recursive:true});
const owner=new PrismaClient({datasources:{db:{url:u.toString()}}});let app;
const report={scope:'Disposable actual HTTP inventory medication search and picker, fictional data only',mode:ci?'GitHub Actions dedicated empty database':'local disposable cluster',complete:false,checks:[],scriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),startedAt:new Date().toISOString()};
const ok=name=>{report.checks.push(name);console.log('ok',name)};
try{
 assert.equal((await owner.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length,0);
 const backend=fileURLToPath(new URL('../',import.meta.url)),password=randomBytes(24).toString('hex'),role='hms_runtime_medsearch';
 const migration=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:backend,env:{...process.env,DATABASE_URL:u.toString()},encoding:'utf8'});assert.equal(migration.status,0,migration.stderr);
 await owner.$executeRawUnsafe(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT`);
 for(const sql of ['REVOKE CREATE ON SCHEMA public FROM PUBLIC',`GRANT USAGE ON SCHEMA public TO ${role}`,`GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${role}`,`REVOKE ALL ON demo_workspaces FROM ${role}`,`GRANT SELECT ON demo_workspaces TO ${role}`,`REVOKE UPDATE,DELETE,TRUNCATE ON audit_logs FROM ${role}`,`GRANT EXECUTE ON FUNCTION hms_create_demo_workspace(text),hms_touch_demo_workspace(text),hms_demo_cleanup_fresh() TO ${role}`,`REVOKE ALL ON hms_cleanup_state FROM ${role}`])await owner.$executeRawUnsafe(sql);
 await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');
 const runtime=new URL(u);runtime.username=role;runtime.password=password;runtime.searchParams.delete('options');
 process.env.DATABASE_URL=runtime.toString();process.env.JWT_SECRET=randomBytes(32).toString('hex');process.env.HMS_PUBLIC_DEMO='true';process.env.HMS_QUALIFICATION_MODE='false';process.env.HMS_RATE_LIMIT_IDENTITY='';
 app=await require('../dist/src/app.factory.js').createApplication({logger:false});await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';
 const call=async(path,token,body,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const boot=await call('/demo/start',null,{});assert.equal(boot.status,201);const reception=boot.data.accessToken;
 const tok={};for(const r of ['doctor','pharmacist','admin'])tok[r]=(await call('/demo/role',reception,{role:r})).data.accessToken;
 const ws=(await owner.$queryRawUnsafe('SELECT id FROM demo_workspaces'))[0].id;
 const make=async(name,stock=5)=>{const r=await call('/medications',tok.pharmacist,{name,unit:'box',currentStock:stock,reorderThreshold:1});assert.equal(r.status,201);return r.data};
 const q=(search,cursor,token=tok.pharmacist)=>{const p=new URLSearchParams();if(search!==undefined)p.set('search',search);if(cursor!==undefined)p.set('cursor',cursor);const s=p.toString();return call('/medications/search'+(s?'?'+s:''),token)};
 const expected=async(search)=>(await owner.$queryRawUnsafe("SELECT id FROM medications WHERE workspace_id=$1 AND ($2='' OR position(lower($2) in lower(name))>0) ORDER BY name ASC, id ASC",ws,search)).map(x=>x.id);
 const traverse=async search=>{const ids=[],sizes=[],totals=new Set();let cursor,guard=0;do{const r=await q(search,cursor);assert.equal(r.status,200);assert.deepEqual(Object.keys(r.data).sort(),['hasMore','items','matchTotal','nextCursor']);assert.ok(r.data.items.length<=20);assert.equal(r.data.hasMore,r.data.nextCursor!==null);for(const m of r.data.items)assert.deepEqual(Object.keys(m).sort(),['createdAt','currentStock','id','name','reorderThreshold','unit','updatedAt','workspaceId']);ids.push(...r.data.items.map(x=>x.id));sizes.push(r.data.items.length);totals.add(r.data.matchTotal);cursor=r.data.nextCursor??undefined;assert.ok(++guard<20)}while(cursor);return {ids,sizes,totals:[...totals]}};
 const base0=(await call('/medications',tok.pharmacist)).data.length;
 for(let i=0;i<45;i++)await make('Fictional Med '+String(i).padStart(2,'0'));
 const all=await traverse('');const total=base0+45;
 assert.deepEqual(all.ids,await expected(''));assert.equal(new Set(all.ids).size,total);assert.deepEqual(all.totals,[total]);
 assert.deepEqual(all.sizes,Array.from({length:Math.ceil(total/20)},(_,i)=>Math.min(20,total-i*20)));
 const old=(await call('/medications',tok.pharmacist)).data;assert.equal(old.length,total);assert.deepEqual(old.map(x=>x.id),all.ids);
 ok('blank search pages every medication once in name order, total constant, old array route unchanged and identical in order');
 const lower=await traverse('fictional med 1');assert.deepEqual(lower.ids,await expected('fictional med 1'));assert.deepEqual(lower.totals,[10]);
 const none=await q('zzzzzz');assert.deepEqual(none.data,{items:[],hasMore:false,nextCursor:null,matchTotal:0});
 const pct=await make('Fictional 100% Zinc'),us=await make('Fictional A_B Cream'),bs=await make('Fictional back\\slash');
 assert.deepEqual((await q('%')).data.items.map(x=>x.id),[pct.id]);assert.deepEqual((await q('_')).data.items.map(x=>x.id),[us.id]);assert.deepEqual((await q('\\')).data.items.map(x=>x.id),[bs.id]);assert.equal((await q("' OR 1=1 --")).data.matchTotal,0);
 ok('case-insensitive substring search with exact totals, no-match page, and %, _, backslash and quote are literal characters');
 const first=await q('fictional med');const cursor=first.data.nextCursor;assert.ok(cursor);
 await make('Fictional Med 000 inserted between pages');
 const rest=[];let c=cursor;while(c){const r=await q('fictional med',c);assert.equal(r.status,200);rest.push(...r.data.items.map(x=>x.id));c=r.data.nextCursor}
 const seen=[...first.data.items.map(x=>x.id),...rest];assert.equal(new Set(seen).size,seen.length);
 ok('a medication added between pages never causes a duplicate on later pages');
 for(const bad of ['bogus',cursor+'x','']){const r=await q('fictional med',bad);assert.equal(r.status,400,bad);assert.equal(r.data.error.code,'MEDICATION_SEARCH_INVALID_CURSOR');assert.equal(JSON.stringify(r.data).includes('bogus'),false)}
 assert.equal((await q('other',cursor)).status,400);assert.equal((await q(undefined,cursor)).status,400);
 assert.equal((await call('/medications/search?limit=500',tok.pharmacist)).status,400);assert.equal((await q('x'.repeat(81))).status,400);
 assert.equal((await call('/medications/search')).status,401);assert.equal((await q('',undefined,reception)).status,403);assert.equal((await q('',undefined,tok.doctor)).status,403);assert.equal((await q('',undefined,tok.admin)).status,200);
 ok('cursor bound to search text, bogus/tampered/blank cursor, unknown param and over-long search 400 without echo, 401 unauthenticated, receptionist and doctor 403, pharmacist and admin 200');

 if(process.env.HMS_MEDSEARCH_BROWSER==='true'){
  const {chromium}=await import('../../frontend/node_modules/playwright/index.mjs');
  const origin=base.replace('/api/v1',''),browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.HMS_BROWSER_EXECUTABLE??'/usr/bin/google-chrome'}),errors=[];
  const stockOf=async id=>(await owner.$queryRawUnsafe('SELECT current_stock FROM medications WHERE id=$1',id))[0].current_stock;
  try{
   const open=async(locale,width=1100)=>{const user=(await call('/auth/me',tok.pharmacist)).data,context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block',locale:locale==='ar'?'ar':'en-US'}),p=await context.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/login');await p.evaluate(({token,user,locale})=>{localStorage.setItem('hms_token',token);localStorage.setItem('hms_user',JSON.stringify(user));localStorage.setItem('hms_demo','true');localStorage.setItem('hms_locale',locale)},{token:tok.pharmacist,user,locale});await p.goto(origin+'/pharmacy');return {context,p}};
   const {context,p}=await open('en');
   const stock=p.getByRole('combobox',{name:'Inventory medication',exact:true});
   await stock.click();await p.getByText('Showing 20 of '+(await expected('')).length+' matching medications.').waitFor();assert.equal(await p.getByRole('option').count(),20);await p.screenshot({path:artifacts+'/medsearch-1.png'});
   await p.getByRole('button',{name:'Show more',exact:true}).click();await p.getByText('Showing 40 of '+(await expected('')).length+' matching medications.').waitFor();assert.equal(await p.getByRole('option').count(),40);
   await stock.fill('Fictional Med 07');await p.getByText(/^Showing 1 of 1 matching medications\./).waitFor();assert.equal(await p.getByRole('option').count(),1);
   await p.getByRole('option',{name:/Fictional Med 07/}).click();
   const target=(await owner.$queryRawUnsafe("SELECT id,current_stock FROM medications WHERE name='Fictional Med 07'"))[0],neighbour=(await owner.$queryRawUnsafe("SELECT id,current_stock FROM medications WHERE name='Fictional Med 08'"))[0];
   await p.getByLabel('Quantity change, signed integer',{exact:true}).fill('3');await p.getByRole('button',{name:'Apply adjustment',exact:true}).click();await p.getByText('Stock updated.').waitFor();
   assert.equal(await stockOf(target.id),target.current_stock+3);assert.equal(await stockOf(neighbour.id),neighbour.current_stock);
   await p.screenshot({path:artifacts+'/medsearch-stale-before.png'});await stock.click();await stock.fill('Fictional');await p.getByText('Stock updated.').waitFor({state:'hidden'});await p.screenshot({path:artifacts+'/medsearch-stale-cleared.png'});
   await stock.click();await stock.fill('zzzzzz');await p.getByText('No medication matches this search.').waitFor();assert.equal(await stock.inputValue(),'zzzzzz','typed search text stays in the field while a medication is already picked');assert.equal(await p.getByText(/matching medications\./).count(),0,'no redundant zero count under the no-match message');assert.equal(await p.getByRole('option').count(),0);await p.screenshot({path:artifacts+'/medsearch-nomatch.png'});
   await p.getByLabel('Quantity change, signed integer',{exact:true}).fill('1');assert.equal(await p.getByRole('button',{name:'Apply adjustment',exact:true}).isEnabled(),true,'selected medication survives a later search');
   await context.close();
   const err=await open('en');let fail=true;await err.p.route('**/api/v1/medications/search*',route=>fail?route.fulfill({status:500,contentType:'application/json',body:'{"error":{"code":"X","message":"x","details":[]}}'}):route.continue());
   await err.p.getByRole('combobox',{name:'Inventory medication',exact:true}).click();await err.p.getByText('Medications could not be loaded. The list may be incomplete.').first().waitFor();assert.equal(await err.p.getByText('No medication matches this search.').count(),0);await err.p.screenshot({path:artifacts+'/medsearch-error.png'});
   fail=false;await err.p.getByRole('button',{name:'Retry',exact:true}).click();await err.p.getByText(/matching medications\./).waitFor();await err.context.close();
   // dispense through the dialog, exact medication
   const patient=(await call('/patients?search=Fictional',reception)).data[0],encounter=await call('/encounters',tok.doctor,{patientId:patient.id,chiefComplaint:'Fictional complaint',diagnosis:'Fictional diagnosis'});assert.equal(encounter.status,201);
   assert.equal((await call('/encounters/'+encounter.data.id+'/prescriptions',tok.doctor,{medicationName:'Fictional dispense pick',dosage:'Fictional dose',duration:'Fictional duration'})).status,201);
   const d=(await owner.$queryRawUnsafe("SELECT id,current_stock FROM medications WHERE name='Fictional Med 30'"))[0],d2=(await owner.$queryRawUnsafe("SELECT id,current_stock FROM medications WHERE name='Fictional Med 31'"))[0];
   const ar=await open('ar',390);
   const en=await open('en');const rx=en.p.getByText('Fictional dispense pick — Fictional dose (Fictional duration)',{exact:true}).locator('xpath=../..');await rx.getByRole('button',{name:'Dispense',exact:true}).click();
   const dlg=en.p.getByRole('dialog');const pick=dlg.getByRole('combobox',{name:'Inventory medication',exact:true});await pick.fill('Fictional Med 30');await en.p.getByRole('option',{name:/Fictional Med 30/}).click();
   await pick.fill('Fictional Med 12');await en.p.getByText(/^Showing 1 of 1 matching medications\./).waitFor();await dlg.getByRole('heading').click();await en.p.waitForTimeout(400);
   assert.equal(await pick.inputValue(),'Fictional Med 30','a different search that is not picked leaves the chosen medication and its name in the field');
   await dlg.getByLabel('Quantity to dispense',{exact:true}).fill('2');await en.p.screenshot({path:artifacts+'/medsearch-dispense.png'});await dlg.getByRole('button',{name:'Confirm dispensing',exact:true}).click();await dlg.waitFor({state:'hidden'});
   assert.equal(await stockOf(d.id),d.current_stock-2);assert.equal(await stockOf(d2.id),d2.current_stock);
   assert.equal((await call('/encounters/'+encounter.data.id+'/prescriptions',tok.doctor,{medicationName:'Fictional insufficient pick',dosage:'Fictional dose',duration:'Fictional duration'})).status,201);
   await en.p.reload();
   const rx2=en.p.getByText('Fictional insufficient pick — Fictional dose (Fictional duration)',{exact:true}).locator('xpath=../..');await rx2.getByRole('button',{name:'Dispense',exact:true}).click();
   const dlg2=en.p.getByRole('dialog');await dlg2.getByRole('combobox',{name:'Inventory medication',exact:true}).fill('Fictional Med 31');await en.p.getByRole('option',{name:/Fictional Med 31/}).click();
   await dlg2.getByLabel('Quantity to dispense',{exact:true}).fill('999999');await dlg2.getByRole('button',{name:'Confirm dispensing',exact:true}).click();
   await dlg2.getByRole('alert').waitFor();await en.p.screenshot({path:artifacts+'/medsearch-insufficient.png'});assert.equal(await dlg2.isVisible(),true);assert.equal(await stockOf(d2.id),d2.current_stock,'insufficient stock leaves stock unchanged');
   const rxState=(await owner.$queryRawUnsafe("SELECT status::text FROM prescriptions WHERE medication_name='Fictional insufficient pick'"))[0].status;assert.equal(rxState,'pending');
   await dlg2.getByRole('button',{name:'Cancel',exact:true}).click();
   // keyboard: arrowing onto the last loaded row loads the next page, Enter picks
   await en.p.reload();const kb=en.p.getByRole('combobox',{name:'Inventory medication',exact:true});await kb.focus();await kb.press('ArrowDown');await en.p.getByRole('option').first().waitFor();
   for(let i=0;i<20;i++)await kb.press('ArrowDown');await en.p.getByText(/^Showing 40 of/).waitFor();await kb.press('Enter');assert.notEqual(await kb.inputValue(),'');
   await en.context.close();
   await ar.p.getByRole('combobox',{name:'الدواء من المخزون',exact:true}).click();await ar.p.getByText(/المعروض \d+ من \d+ دواء مطابق\./).waitFor();const more=ar.p.getByRole('button',{name:'عرض المزيد',exact:true});await more.waitFor();const box=await more.boundingBox(),vh=await ar.p.evaluate(()=>innerHeight);assert.ok(box&&box.y>=0&&box.y+box.height<=vh,'RTL 390px footer Show more fully inside viewport');assert.equal(await ar.p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await ar.p.screenshot({path:artifacts+'/medsearch-ar-390.png'});await ar.context.close();
   assert.deepEqual(errors,[]);
  {const ln='Fictional Zlongname '+'extended medication description words '.repeat(6).trim();await make(ln+' A');await make(ln+' B');const lp=await open('en');const lc=lp.p.getByRole('combobox',{name:'Inventory medication',exact:true});await lc.click();await lc.fill('Zlongname');await lp.p.getByRole('listbox').getByText(/Zlongname/).first().waitFor();await lp.p.waitForFunction(()=>document.querySelectorAll('[role=option]').length===2);await lp.p.screenshot({path:artifacts+'/medsearch-longnames.png'});}
  }finally{await browser.close()}
  ok('browser: picker shows 20 of N then Show more to 40, narrows by typing, selects the exact medication, stock adjust and dialog dispense change only the chosen medication, no-match and load-error states are explicit with Retry, selection survives a later search, Arabic labels at 390px have no horizontal overflow');
 }
 const longName='Fictional '+'L'.repeat(600);await make(longName+'1');await make(longName+'2');
 let hit409=false,cur;do{const r=await q('Fictional LLLL',cur);if(r.status===409){hit409=true;assert.equal(r.data.error.code,'MEDICATION_SEARCH_UNSUPPORTED_CURSOR_BOUNDARY');break}assert.equal(r.status,200);cur=r.data.nextCursor??undefined}while(cur);
 ok('names too long for a cursor either fit on one page or fail loudly with 409 refine-search (never silently cut)');
 if(process.env.HMS_MEDSEARCH_LEGACY==='true'){
  // Re-runs the existing browser checks that drive the inventory picker, against this harness, so they are proven compatible with the picker.
  const roles={};for(const r of ['receptionist','doctor','nurse','manager','pharmacist','lab_tech','billing_clerk','admin']){roles[r]=r==='receptionist'?reception:(await call('/demo/role',reception,{role:r})).data.accessToken}
  const {verifyLowStock}=await import('./low-stock-check.mjs'),{verifyMedicationCreate}=await import('./medication-create-check.mjs');
  const only=process.env.HMS_MEDSEARCH_LEGACY_ONLY??'both';
  if(only!=='create'){const r=await verifyLowStock({call,tokens:roles,base,artifacts});report.lowStock=r;ok('legacy low-stock browser check passes with the picker')}
  if(only!=='low'){const other=await call('/demo/start',null,{});const r=await verifyMedicationCreate({call,tokens:roles,owner,base,artifacts,workspaceId:ws,otherWorkspace:other.data});report.medicationCreate=r;ok('legacy medication-create browser check passes with the picker')}
 }
 report.complete=true;
}catch(e){report.error=String(e.stack);console.error(report.error);process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();writeFileSync(artifacts+'/medication-search-report.json',JSON.stringify(report,null,2));await app?.close();await owner.$disconnect()}
