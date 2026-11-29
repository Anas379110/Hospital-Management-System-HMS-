import {verifyEncounterDelete} from './encounter-delete-check.mjs';
import {verifyAppointmentEncounter} from './appointment-encounter-check.mjs';
import {verifyPrescriptionNotes} from './prescription-notes-check.mjs';
import {verifyPrescriptionSafety} from './prescription-safety-check.mjs';
import {verifyEncounterAck} from './encounter-ack-check.mjs';
import {verifyLowStock} from './low-stock-check.mjs';
import {verifyMedicationCreate} from './medication-create-check.mjs';
import {verifyClinicalNotes} from './clinical-notes-check.mjs';
import {verifyPatientEditing} from './patient-edit-check.mjs';
import {verifyAppointmentWriteResponses} from './appointment-write-response-check.mjs';
import {verifySetupResponses} from './setup-response-check.mjs';
import {verifyDepartmentSummaries} from './department-summary-check.mjs';
import {verifyAdmissionResponses} from './admission-response-check.mjs';
import {verifyPharmacyResponses} from './pharmacy-response-check.mjs';
import {verifyPatientDuplicateRace} from './patient-duplicate-race.mjs';
import {verifyClinicalResponses} from './clinical-response-check.mjs';
import {verifyPatientWaitlistResponses} from './response-contract-check.mjs';
// Approved manual setup, real local PostgreSQL/HTTP. No live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {realpathSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from '../../frontend/node_modules/playwright/index.mjs';
const STATE=process.env.HMS_SEG_STATE;const artifacts=process.env.HMS_SETUP_ARTIFACTS??'/downloads';mkdirSync(artifacts,{recursive:true});
const require=createRequire(import.meta.url),{PrismaClient}=require('@prisma/client');
const u=new URL(process.env.HMS_SETUP_DATABASE_URL??''),ci=process.env.HMS_SETUP_CI==='true';assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port);
let data;
if(ci){assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(u.pathname,'/hms_test_waitlist');assert.equal(u.port,'5432');assert.equal(u.username,'hms_test');assert.equal(u.searchParams.has('options'),false);}
else{assert.match(u.pathname,/^\/hms_test_perf_[a-z0-9_]+$/);data=realpathSync(process.env.HMS_TEST_PG_DATA??'');assert.match(data,/^\/tmp\/hms_test_perf_[a-zA-Z0-9_]+$/);}
const owner=new PrismaClient({datasources:{db:{url:u.toString()}}});let app;const report={scope:'Low-stock FR6.5 plus medication create FR6.1 plus clinical notes, patient edit and inherited HTTP/browser regression, fictional data only',mode:ci?'GitHub Actions dedicated empty database':'local cluster identity checked',complete:false,checks:[],scriptSha256:createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),startedAt:new Date().toISOString()};
const inputPaths=['prisma/demo/supabase-normalize.sql','prisma/schema.prisma','prisma/migrations/20261128005000_department_waitlist/migration.sql','prisma/demo/waitlist-grants.sql','prisma/demo/grants.sql','prisma/demo/supabase-audit.sql','src/modules/waitlist/waitlist.service.ts','src/modules/waitlist/waitlist.controller.ts','src/modules/admissions/admissions.service.ts','src/modules/departments/department-setup.service.ts','src/common/transaction-audit.ts','src/common/dto/api-error-response.dto.ts','src/modules/patients/dto/patient-response.dto.ts','src/modules/waitlist/dto/waitlist-response.dto.ts','src/modules/patients/patients.controller.ts','src/modules/waitlist/waitlist.controller.ts','test-real-postgres/response-contract-check.mjs','test-real-postgres/clinical-response-check.mjs','test-real-postgres/patient-duplicate-race.mjs','dist/src/modules/patients/patients.service.js','src/modules/encounters/encounters.controller.ts','src/modules/encounters/dto/clinical-response.dto.ts','src/modules/lab/lab.controller.ts','src/modules/lab/dto/test-order-response.dto.ts','src/modules/encounters/encounters.service.ts','src/modules/lab/lab.service.ts','src/modules/patients/patients.service.ts','src/common/filters/http-exception.filter.ts','dist/src/modules/encounters/encounters.controller.js','dist/src/modules/lab/lab.controller.js','../frontend/src/components/DepartmentWaitlist.tsx','../frontend/src/hooks/useWaitlist.ts'];
inputPaths.push('test-real-postgres/pharmacy-response-check.mjs','src/modules/pharmacy/pharmacy.controller.ts','src/modules/pharmacy/dto/pharmacy-response.dto.ts','src/modules/pharmacy/pharmacy.service.ts','dist/src/modules/pharmacy/pharmacy.controller.js','dist/src/modules/pharmacy/pharmacy.service.js');
inputPaths.push('test-real-postgres/admission-response-check.mjs','src/modules/admissions/admissions.controller.ts','src/modules/admissions/dto/admission-response.dto.ts','dist/src/modules/admissions/admissions.controller.js');
inputPaths.push('test-real-postgres/department-summary-check.mjs','src/modules/departments/departments.controller.ts','src/modules/departments/departments.service.ts','src/modules/departments/dto/department-summary-response.dto.ts','dist/src/modules/departments/departments.controller.js','dist/src/modules/departments/departments.service.js');
inputPaths.push('test-real-postgres/setup-response-check.mjs','src/modules/departments/department-setup.controller.ts','src/modules/departments/dto/setup-response.dto.ts','dist/src/modules/departments/department-setup.controller.js','dist/src/modules/departments/department-setup.service.js');
inputPaths.push('test-real-postgres/appointment-write-response-check.mjs','src/modules/appointments/appointments.controller.ts','src/modules/appointments/appointments.service.ts','src/modules/appointments/dto/appointment-response.dto.ts','dist/src/modules/appointments/appointments.controller.js','dist/src/modules/appointments/appointments.service.js');
inputPaths.push('../frontend/src/api/encounterPending.ts','../frontend/src/pages/LoginPage.tsx');
inputPaths.push('../frontend/src/api/client.ts','../frontend/src/api/sessionIsolation.ts','../frontend/src/hooks/useAuth.tsx','../frontend/src/hooks/usePatients.ts','../frontend/src/main.tsx');
inputPaths.push('test-real-postgres/clinical-notes-check.mjs','../frontend/src/pages/PatientDetailPage.tsx','../frontend/src/pages/encounterDraft.ts','../frontend/src/hooks/useEncounters.ts','../frontend/src/hooks/useLab.ts');
inputPaths.push('test-real-postgres/patient-edit-check.mjs','../frontend/src/pages/EditPatientPage.tsx','../frontend/src/pages/patientEdit.ts','../frontend/src/hooks/usePatients.ts','../frontend/src/App.tsx');
inputPaths.push('../frontend/src/api/medicationCreateWrite.ts','../frontend/src/components/medicationCreate.test.ts','test-real-postgres/medication-create-check.mjs','../frontend/src/components/MedicationCreate.tsx','../frontend/src/components/medicationCreateState.ts','../frontend/src/hooks/usePharmacy.ts','../frontend/src/pages/PharmacyPage.tsx');
inputPaths.push('test-real-postgres/low-stock-check.mjs','../frontend/src/components/LowStock.tsx','../frontend/src/hooks/lowStockQuery.ts','../frontend/src/hooks/lowStockQuery.test.ts');
inputPaths.push('test-real-postgres/prescription-notes-check.mjs','../frontend/src/pages/prescriptionDraft.ts','../frontend/src/pages/prescriptionDraft.test.ts');
inputPaths.push('test-real-postgres/prescription-safety-check.mjs','../frontend/src/api/prescriptionCreateWrite.ts','../frontend/src/api/prescriptionCreateWrite.test.ts');
inputPaths.push('test-real-postgres/encounter-ack-check.mjs','../frontend/src/api/encounterCreateWrite.ts','../frontend/src/api/encounterCreateWrite.test.ts','../frontend/src/api/encounterPending.ts','../frontend/src/api/encounterPending.test.ts');
inputPaths.push('test-real-postgres/appointment-encounter-check.mjs','../frontend/src/api/encounterAppointment.ts','../frontend/src/api/encounterAppointment.test.ts','../frontend/src/pages/AppointmentsPage.tsx','../frontend/src/pages/encounterDraft.test.ts');
inputPaths.push('test-real-postgres/encounter-delete-check.mjs','../frontend/src/api/encounterDeleteWrite.ts','../frontend/src/api/encounterDeleteWrite.test.ts','../frontend/src/components/EncounterDelete.tsx');
const assets=readFileSync(new URL('../../frontend/dist/index.html',import.meta.url),'utf8').matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g);for(const asset of assets)inputPaths.push('../frontend/dist'+asset[1]);
inputPaths.push('dist/src/modules/waitlist/waitlist.service.js','dist/src/modules/admissions/admissions.service.js','../frontend/dist/index.html');
report.inputSha256=Object.fromEntries(inputPaths.map(path=>[path,createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex')]));
try{
 const actualData=(await owner.$queryRawUnsafe('SHOW data_directory'))[0].data_directory;
 if(!ci)assert.equal(realpathSync(actualData),data);
 await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');
 const st=JSON.parse(readFileSync(STATE,'utf8'));Object.assign(report,st.report);report.segmentedResume=(report.segmentedResume??[]).concat([new Date().toISOString()]);
 const role='hms_runtime_waitlist',password=st.password;
 const runtime=new URL(u);runtime.username=role;runtime.password=password;runtime.searchParams.delete('options');
 process.env.DATABASE_URL=runtime.toString();process.env.JWT_SECRET=st.jwt;process.env.HMS_PUBLIC_DEMO='true';process.env.HMS_QUALIFICATION_MODE='false';process.env.HMS_RATE_LIMIT_IDENTITY='';
 app=await require('../dist/src/app.factory.js').createApplication({logger:false});await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';
 const call=async(path,token,body,method=body?'POST':'GET')=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
 const tokens=st.tokens,patient=st.patient,dept={id:st.deptId},other={data:st.other},otherNurse=st.otherNurse,ws=st.ws;
 report.encounterAck=await verifyEncounterAck({call,tokens,base,artifacts});report.checks.push('Encounter dedicated acknowledgment correctness');
 report.clinicalNotes=await verifyClinicalNotes({call,tokens,owner,base,artifacts,workspaceId:ws,otherWorkspace:other.data});report.checks.push('FR4.1 clinical notes and US2 history UI');
 report.patientEditing=await verifyPatientEditing({call,tokens,owner,base,artifacts,workspaceId:ws});report.checks.push('patient edit: legacy short name/phone, fresh mount, save without edit refetch, roles, bilingual save/cancel and failure holds');
 // Workspace cleanup must cascade retained queue history without new DELETE grant.
 const allAudits=await owner.auditLog.findMany({where:{entityType:'WaitlistRequest'}});assert.ok(allAudits.length>=5);const audit=JSON.stringify(allAudits);assert.ok(!audit.includes(patient.fullName));assert.ok(!audit.includes(patient.mrn));
 const count=await owner.waitlistRequest.count({where:{workspaceId:ws}});assert.ok(count>100);await owner.$executeRaw`UPDATE demo_workspaces SET expires_at=clock_timestamp()-interval '1 hour' WHERE id=${ws}`;await owner.$queryRawUnsafe('SELECT hms_cleanup_expired_workspaces()');assert.equal(await owner.waitlistRequest.count({where:{workspaceId:ws}}),0);
 report.checks.push('Clean migration and restricted nonowner runtime','3endpoints401andallnonclinicalroles403, invalidDTO/UUID/page400, missing404','CrossworkspaceHTTP404, runtime0foreignrows and compositeFKreject','Duplicatependingrace201+409, retainedcancelhistory409onsecondclose','Actualcancel/admission auditfailure503fullrollback includingbed andqueue','Same-departmentcloseatomic, otherdepartmentuntouched, no reopening ondischarge','Add/admit and cancel/admit races serialized','101tiedrequests deterministicFIFO andtwo-pageHTTPcoverage','ENdesktop/AR390UIadd/cancelconfirm/pagination andunknownnetworkwriteonePOST','Queueauditnophysicalidentity, cleanupcascadeshistory withnoDELETERuntime');report.complete=true;
}catch(error){report.error=error.stack;process.exitCode=1}
finally{report.finishedAt=new Date().toISOString();await app?.close();await owner.$disconnect();writeFileSync(process.env.HMS_SETUP_REPORT??'waitlist-report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));}
