'use strict';
// Fictional production UI qualification only, not a delivered Windows launcher.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
module.exports=async function({home,onToken,onPhase,onScan,onUiDiagnostic}){
 const base=__dirname,origin='http://127.0.0.1:55775',assets=path.join(base,'frontend','dist');
 const manifest=JSON.parse(fs.readFileSync(path.join(base,'frontend-build.json'),'utf8'));
 assert.equal(hash(fs.readFileSync(path.join(assets,'index.html'))),manifest.files['index.html']);
 const {chromium}=require(path.join(base,'frontend','node_modules','playwright'));
 const executable=chromium.executablePath();assert.equal(hash(fs.readFileSync(executable)),manifest.chromiumSha256);
 const browserHome=path.join(home,'ui-home');fs.mkdirSync(browserHome);const screenshots=[];
 const result={browserIdentity:'restricted-probe-user',browserVersion:null,chromiumSha256:manifest.chromiumSha256,playwrightVersion:manifest.playwrightVersion,noSandbox:true,egressScope:'page-layer-only-not-OS-browser-egress',externalAttempts:0,pageErrors:0,languages:[],skips:['doctor','nurse','manager','pharmacist','lab_tech','billing_clerk','clinical-chain','recovery','delivered-runtime'],assetsMatched:false};
 const loaded=new Set(),pending=[];let tokens=0;let observationFailed=false;
 let step='none',language='none',counter=0;
 const mark=value=>{step=value;counter++;};
 try{for(const lang of ['en','ar']){
  language=lang;mark('language-start');
  onPhase('ui-launch');let context;const profile=path.join(browserHome,'profile-'+lang);fs.mkdirSync(profile);
  try{
   try{context=await chromium.launchPersistentContext(profile,{executablePath:executable,headless:true,timeout:15000,viewport:{width:lang==='ar'?390:1280,height:1100},timezoneId:'Europe/Istanbul',serviceWorkers:'block',args:['--no-sandbox'],env:{SystemRoot:process.env.SystemRoot,windir:process.env.SystemRoot,USERPROFILE:browserHome,HOME:browserHome,APPDATA:browserHome,LOCALAPPDATA:browserHome,TEMP:browserHome,TMP:browserHome,PATH:path.dirname(process.execPath)}});}catch(error){onPhase(error.name==='TimeoutError'?'ui-launch-timeout':'ui-launch-failed');throw Error('Fixed UI launch failure');}
   result.browserVersion=await context.newCDPSession(context.pages()[0]).then(async session=>{const value=await session.send('Browser.getVersion');await session.detach();assert.match(value.product,/^(?:Chrome|HeadlessChrome)\/\d+(?:\.\d+){1,3}$/);return value.product;});
   await context.route('**/*',route=>{let allowed=false;try{allowed=new URL(route.request().url()).origin===origin;}catch{}if(allowed)return route.continue();result.externalAttempts++;return route.abort();});
   await context.routeWebSocket('**/*',ws=>{result.externalAttempts++;ws.close();});
   const page=context.pages()[0]||await context.newPage();page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);page.on('pageerror',()=>result.pageErrors++);
   await page.route('**/api/v1/demo/{start,role}',async route=>{try{const response=await route.fetch();assert.equal(response.status(),201);const body=await response.json();assert.equal(typeof body.accessToken,'string');assert.ok(body.accessToken.length>12);onToken(body.accessToken);tokens++;await route.fulfill({response});}catch{observationFailed=true;await route.abort();}});
   page.on('response',response=>{pending.push((async()=>{
    const u=new URL(response.url());if(u.origin!==origin)return;
    if(u.pathname.startsWith('/assets/')){const name=u.pathname.slice(1);assert.ok(Object.hasOwn(manifest.files,name));assert.equal(response.status(),200);assert.equal(hash(await response.body()),manifest.files[name]);loaded.add(name);}
   })().catch(()=>{observationFailed=true;}));});
   const dict=JSON.parse(fs.readFileSync(path.join(base,'frontend','src','i18n',lang+'.json'),'utf8'));
   const label=k=>k.split('.').reduce((v,p)=>v[p],dict),button=(k,scope=page)=>scope.getByRole('button',{name:label(k),exact:true});
   const capture=async name=>{await Promise.all(pending);assert.equal(observationFailed,false);onScan(await page.locator('body').innerText());await page.evaluate(()=>document.fonts.ready);assert.equal(await page.locator('html').getAttribute('lang'),lang);assert.equal(await page.locator('html').getAttribute('dir'),lang==='ar'?'rtl':'ltr');assert.equal(await page.locator('input[type=password]').count(),0);const file=lang+'-'+name+'.png';await page.screenshot({path:path.join(home,file),fullPage:true});screenshots.push(file);};
   onPhase('ui-first-load');await page.goto(origin+'/login');
   if(lang==='en')await page.getByRole('button',{name:'English',exact:true}).click();
   const index=await page.request.get(origin+'/login');assert.equal(hash(await index.body()),manifest.files['index.html']);await capture('login');
   onPhase('ui-workspace');await button('demo.start').click();await page.waitForURL(u=>u.pathname!=='/login');await capture('landing');
   const changeRole=async role=>{const select=page.getByRole('combobox',{name:label('demo.role'),exact:true});await select.click();const response=page.waitForResponse(r=>r.url()===origin+'/api/v1/demo/role'&&r.request().method()==='POST');await page.getByRole('option',{name:label('roles.'+role),exact:true}).click();assert.equal((await response).status(),201);await page.waitForLoadState('load');await page.getByRole('combobox',{name:label('demo.role'),exact:true}).filter({hasText:label('roles.'+role)}).waitFor();};
   onPhase('ui-admin');await changeRole('admin');await page.goto(origin+'/departments');await button('setup.createDepartment').click();let dialog=page.getByRole('dialog');
   await dialog.getByLabel(label('setup.nameAr'),{exact:true}).fill('قسم تجربة ويندوز '+lang);await dialog.getByLabel(label('setup.nameEn'),{exact:true}).fill('Fictional Windows Department '+lang);await capture('admin-dialog');
   let waiting=page.waitForResponse(r=>r.url()===origin+'/api/v1/departments'&&r.request().method()==='POST');await button('setup.confirm',dialog).click();let response=await waiting;assert.equal(response.status(),201);const department=await response.json();assert.equal(department.nameEn,'Fictional Windows Department '+lang);await dialog.waitFor({state:'hidden'});
   await page.getByRole('combobox',{name:label('departments.choose'),exact:true}).click();await page.locator('[role=option][data-value="'+department.id+'"]').click();await button('setup.createBed').click();dialog=page.getByRole('dialog');await dialog.getByLabel(label('setup.bedNumber'),{exact:true}).fill('WIN-'+lang);
   waiting=page.waitForResponse(r=>r.url()===origin+'/api/v1/departments/'+department.id+'/beds'&&r.request().method()==='POST');await button('setup.confirm',dialog).click();response=await waiting;assert.equal(response.status(),201);assert.equal((await response.json()).status,'available');await dialog.waitFor({state:'hidden'});await capture('admin-setup');
   onPhase('ui-patient');mark('role-switch');await changeRole('receptionist');mark('form-open');await page.goto(origin+'/patients/new');mark('form-capture');await capture('patient-form');
   mark('form-fill');
   await page.getByLabel(label('patients.fullName'),{exact:true}).fill('Fictional Windows UI '+lang);await page.getByLabel(label('patients.dateOfBirth'),{exact:true}).fill('1991-01-01');mark('gender-select');await page.locator('form').getByRole('combobox').click();await page.getByRole('option',{name:label('patients.genderMale'),exact:true}).click();await page.getByLabel(label('patients.phone'),{exact:true}).fill('0000412345');
   mark('submit-wait');waiting=page.waitForResponse(r=>r.url()===origin+'/api/v1/patients'&&r.request().method()==='POST');await button('patients.save').click();response=await waiting;assert.equal(response.status(),201);const patient=await response.json();assert.equal(patient.fullName,'Fictional Windows UI '+lang);mark('redirect');await page.waitForURL(u=>u.pathname==='/patients');mark('detail-open');await page.goto(origin+'/patients/'+patient.id);assert.equal(typeof patient.mrn,'string');assert.ok(patient.mrn.length>0);await page.getByText(patient.fullName+' ('+patient.mrn+')',{exact:true}).first().waitFor();mark('detail-capture');await capture('patient');
   mark('storage-check');const storage=await page.evaluate(()=>({local:Object.fromEntries(Object.entries(localStorage)),session:Object.fromEntries(Object.entries(sessionStorage))}));assert.deepEqual(Object.keys(storage.session),[]);assert.deepEqual(await context.cookies(),[]);assert.ok(Object.keys(storage.local).every(k=>['hms_token','hms_user','hms_demo','hms_locale'].includes(k)));const token=storage.local.hms_token;assert.ok(token);const stored=JSON.parse(storage.local.hms_user);assert.equal(stored.role,'receptionist');assert.ok(stored.userId);assert.equal(storage.local.hms_demo,'true');if(lang==='en')assert.equal(storage.local.hms_locale,'en');else assert.ok(storage.local.hms_locale===undefined||storage.local.hms_locale==='ar');onScan(JSON.stringify(result));mark('readback');const readback=await page.request.get(origin+'/api/v1/patients/'+patient.id,{headers:{Authorization:'Bearer '+token}});assert.equal(readback.status(),200);assert.equal((await readback.json()).fullName,patient.fullName);
   mark('missing-api');const missing=await page.request.get(origin+'/api/v1/windows-probe-missing');assert.ok(missing.status()>=400);assert.ok(!(await missing.text()).includes('<html'));await Promise.all(pending);
   result.languages.push({lang,viewport:lang==='ar'?390:1280,roles:['receptionist','admin'],workspace:true,department:true,bed:true,patientCreated:true,patientReadback:true,missingApiNotSpa:true});
  }finally{if(context)await Promise.race([context.close(),new Promise((_,reject)=>setTimeout(()=>reject(Error('UI close deadline')),10000).unref())]);}
 }
 mark('final-scan');onPhase('ui-scan');await Promise.all(pending);assert.equal(observationFailed,false);assert.equal(tokens,6);assert.equal(result.externalAttempts,0);assert.equal(result.pageErrors,0);for(const name of Object.keys(manifest.files).filter(n=>n.startsWith('assets/')&&n.endsWith('.js')))assert.ok(loaded.has(name));result.assetsMatched=true;
 onScan(JSON.stringify(result));result.screenshots=screenshots.map(name=>({name,sha256:hash(fs.readFileSync(path.join(home,name)))}));assert.equal(result.screenshots.length,12);
 return result;
 }catch(error){onUiDiagnostic({language,step,failureClass:error?.name==='TimeoutError'?'timeout':error?.code==='ERR_ASSERTION'?'assertion':['form-open','detail-open','redirect'].includes(step)?'navigation':'other',counter});throw Error('Fixed UI failure');}
};
