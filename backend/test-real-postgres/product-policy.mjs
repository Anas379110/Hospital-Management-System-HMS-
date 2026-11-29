// Local actual-app qualification for the approved product policy. Disposable cluster, fictional records only.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
export async function qualifyProductPolicy({call,owner,token,workspace,actor,report,api,artifacts}) {
 const assert=(await import('node:assert/strict')).default;
 const checks=[];const remember=n=>checks.push(n);
 const roleToken=async role=>{const r=await call('/demo/role',token,'POST',{role});assert.equal(r.status,201);return r.data.accessToken};
 const tokens={};for(const role of ['admin','receptionist','doctor','nurse','manager','pharmacist','lab_tech','billing_clerk'])tokens[role]=await roleToken(role);
 const created=await call('/patients',tokens.receptionist,'POST',{fullName:'Fictional Policy Target',dateOfBirth:'1990-01-01',gender:'male',phone:'0000000000'});
 assert.equal(created.status,201);const p=created.data,path='/patients/'+p.id;
 const audits=async action=>owner.$queryRawUnsafe("SELECT user_id,old_value,new_value FROM audit_logs WHERE action=$1 AND entity_id=$2 ORDER BY created_at",action,p.id);
 const row=async()=>(await owner.$queryRawUnsafe('SELECT date_of_birth::date::text AS dob,gender::text AS gender,phone,address FROM patients WHERE id=$1',p.id))[0];
 const before=await row();const auditsBefore=(await audits('PATIENT_UPDATED')).length;
 // Receptionist and every other non-admin role: 403, no partial mutation, no audit row.
 for(const role of ['receptionist','doctor','nurse','manager','pharmacist','lab_tech','billing_clerk'])for(const body of [{dateOfBirth:'2000-02-02'},{gender:'female'},{phone:'999',dateOfBirth:'2000-02-02'},{phone:'999',gender:'female'}]){assert.equal((await call(path,tokens[role],'PATCH',body)).status,403)}
 assert.deepEqual(await row(),before);assert.equal((await audits('PATIENT_UPDATED')).length,auditsBefore);remember('every nonadmin role403 on DOB/gender incl. mixed patches; no partial mutation, no audit row');
 // Ordinary fields remain admin+reception.
 assert.equal((await call(path,tokens.receptionist,'PATCH',{phone:'111'})).status,200);assert.equal((await call(path,tokens.admin,'PATCH',{phone:'222'})).status,200);assert.equal((await call(path,tokens.doctor,'PATCH',{phone:'333'})).status,403);assert.equal((await row()).phone,'222');remember('ordinary fields remain admin and receptionist only');
 // Invalid correction values for admin.
 for(const body of [{dateOfBirth:null},{gender:null},{dateOfBirth:'not-a-date'},{dateOfBirth:'2000-13-45'},{gender:'other'}])assert.equal((await call(path,tokens.admin,'PATCH',body)).status,400);assert.deepEqual({...(await row()),phone:0},{...before,phone:0,});remember('admin invalid/null DOB and gender rejected400, unchanged');
 // Admin correction succeeds with redacted audit.
 const ok=await call(path,tokens.admin,'PATCH',{dateOfBirth:'1991-03-04',gender:'female',address:'Fictional Admin Address'});assert.equal(ok.status,200);
 const after=await row();assert.equal(after.dob,'1991-03-04');assert.equal(after.gender,'female');
 const a=(await audits('PATIENT_UPDATED')).at(-1);const blob=JSON.stringify(a);assert.ok(!blob.includes('1991-03-04')&&!blob.includes('1990-01-01')&&!blob.includes('Fictional Admin Address'));assert.ok(blob.includes('dateOfBirth')&&blob.includes('gender')&&blob.includes('REDACTED'));remember('admin correction persists; audit records changed fields with values redacted');
 // Audit failure rolls back the correction.
 await owner.$executeRawUnsafe("CREATE FUNCTION hms_test_policy_audit_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='PATIENT_UPDATED' THEN RAISE EXCEPTION 'fictional audit failure'; END IF; RETURN NEW; END $$");await owner.$executeRawUnsafe('CREATE TRIGGER hms_test_policy_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION hms_test_policy_audit_reject()');
 try{const r=await call(path,tokens.admin,'PATCH',{dateOfBirth:'1999-09-09',gender:'male'});assert.equal(r.status,503);assert.deepEqual(await row(),after)}finally{await owner.$executeRawUnsafe('DROP TRIGGER hms_test_policy_audit_failure ON audit_logs');await owner.$executeRawUnsafe('DROP FUNCTION hms_test_policy_audit_reject()')}remember('audit failure503 rolls back DOB/gender correction');
 // Foreign workspace and inactive admin.
 const foreign=await call('/demo/start',null,'POST',{});assert.equal(foreign.status,201);const fa=await call('/demo/role',foreign.data.accessToken,'POST',{role:'admin'});assert.equal(fa.status,201);assert.equal((await call(path,fa.data.accessToken,'PATCH',{dateOfBirth:'2001-01-01'})).status,404);assert.deepEqual(await row(),after);remember('foreign workspace404 and unchanged');
 const adminId=(await owner.$queryRawUnsafe("SELECT id FROM users WHERE workspace_id=$1 AND role='admin'::\"Role\"",workspace))[0].id;await owner.$executeRawUnsafe('UPDATE users SET is_active=false WHERE id=$1',adminId);try{const r=await call(path,tokens.admin,'PATCH',{gender:'male'});assert.ok([401,403].includes(r.status));assert.deepEqual(await row(),after)}finally{await owner.$executeRawUnsafe('UPDATE users SET is_active=true WHERE id=$1',adminId)}remember('inactive admin cannot correct');
 // Zero patient responsibility invoices stay open and editable.
 const mk=async(body)=>{const r=await call('/invoices',tokens.billing_clerk,'POST',{patientId:p.id,...body});assert.equal(r.status,201,JSON.stringify(r.data));return r.data};
 const cases={full:{insuranceCoveragePercent:100,items:[{description:'Fictional consult',quantity:1,unitPrice:5000}]},freeItem:{items:[{description:'Fictional free item',quantity:2,unitPrice:0}]},rounding:{insuranceCoveragePercent:99,items:[{description:'Fictional small item',quantity:1,unitPrice:49}]}};
 const invoices={};
 for(const [name,body] of Object.entries(cases)){const inv=await mk(body);invoices[name]=inv.id;const g=await call('/invoices/'+inv.id,tokens.billing_clerk);assert.equal(g.status,200);assert.notEqual(g.data.status,'paid');assert.notEqual(g.data.status,'cancelled');const t=g.data.totals??g.data;assert.equal(t.remaining??0,0);assert.equal(t.patientResponsibility??0,0);
  const pay=await call('/invoices/'+inv.id+'/payments',tokens.billing_clerk,'POST',{amount:1,method:'cash'});assert.ok(pay.status>=400&&pay.status<500);assert.equal((await owner.$queryRawUnsafe('SELECT count(*)::int AS n FROM payments WHERE invoice_id=$1',inv.id))[0].n,0);
  const add=await call('/invoices/'+inv.id+'/items',tokens.billing_clerk,'POST',{description:'Fictional extra service',quantity:1,unitPrice:1000});assert.equal(add.status,201,JSON.stringify(add.data));
  const g2=await call('/invoices/'+inv.id,tokens.billing_clerk);const t2=g2.data.totals??g2.data;assert.equal(g2.data.status,'unpaid');if(name==='full'){assert.equal(t2.remaining??0,0);continue}assert.ok(t2.remaining>0);
  const pay2=await call('/invoices/'+inv.id+'/payments',tokens.billing_clerk,'POST',{amount:t2.remaining,method:'cash'});assert.equal(pay2.status,201,JSON.stringify(pay2.data));const g3=await call('/invoices/'+inv.id,tokens.billing_clerk);assert.equal(g3.data.status,'paid');
 }
 remember('100% coverage, zero-price item and rounding-to-zero invoices stay unpaid/open, reject payment, accept added item, (full coverage stays at zero after more items; others) become payable and close only when positive balance is fully paid');
 report.policyQualification=checks;report.invoices=invoices;report.patientId=p.id;
 // Browser pixels, actual compiled app serving built frontend.
 const {chromium}=await import(createRequire(import.meta.url).resolve('../../frontend/node_modules/playwright/index.mjs').replace(/^file:\/\//,'')).catch(()=>import('../../frontend/node_modules/playwright/index.mjs'));
 const axeSrc=readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js',import.meta.url),'utf8');
 const browser=await chromium.launch({headless:true,executablePath:process.env.HMS_BROWSER_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});const shots=[],axe=[];
 try{
  const zero=await mk(cases.full);
  for(const lang of ['en','ar'])for(const width of [1280,390]){
   const labels=JSON.parse(readFileSync(new URL('../../frontend/src/i18n/'+lang+'.json',import.meta.url)));
   for(const [name,role,url] of [['admin-edit','admin','/patients/'+p.id+'/edit'],['reception-edit','receptionist','/patients/'+p.id+'/edit'],['zero-due','billing_clerk','/billing?invoice='+zero.id]]){
    const user=(await call('/auth/me',tokens[role])).data;const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const page=await ctx.newPage();page.setDefaultTimeout(10000);const errs=[];page.on('pageerror',e=>errs.push(e.message));
    await page.goto(api+'/login');await page.evaluate(({token,user,lang})=>{localStorage.setItem('hms_token',token);localStorage.setItem('hms_user',JSON.stringify(user));localStorage.setItem('hms_demo','true');localStorage.setItem('hms_locale',lang)},{token:tokens[role],user,lang});
    await page.goto(api+url);
    if(name==='zero-due'){await page.getByTestId('billing-no-current-due').waitFor();assert.equal(await page.getByTestId('billing-no-current-due').innerText(),labels.billing.noCurrentDue);assert.equal(await page.getByLabel(labels.billing.description).count()>0,true)}
    else{await page.getByLabel(labels.patients.phone,{exact:true}).waitFor();const dob=await page.getByLabel(labels.patients.dateOfBirth,{exact:true}).count();assert.equal(dob,role==='admin'?1:0);if(role==='admin')assert.equal(await page.getByLabel(labels.patients.gender,{exact:true}).count(),1);await page.getByText(role==='admin'?labels.patientEdit.adminCorrection:labels.patientEdit.fixedFields,{exact:true}).waitFor()}
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);assert.equal(overflow,false);
    await page.evaluate(axeSrc);const res=await page.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa']}));axe.push({name,lang,width,violations:res.violations.map(v=>v.id+':'+v.nodes.length)});assert.equal(res.violations.length,0,JSON.stringify(res.violations.map(v=>v.id)));
    const f=`${artifacts}/policy-${name}-${lang}-${width}.png`;await page.screenshot({path:f,animations:'disabled',fullPage:true});shots.push(f);assert.equal(errs.length,0);await ctx.close();
   }}
 }finally{await browser.close()}
 report.screenshots=shots;report.axe=axe;
}
