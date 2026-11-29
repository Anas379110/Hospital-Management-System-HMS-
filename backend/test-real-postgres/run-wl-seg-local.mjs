// Local launcher for segmented, resumable run of waitlist.mjs sequence (same DB across restarts). Disposable cluster only.
const {default:EmbeddedPostgres}=await import(process.env.HMS_EMBEDDED_POSTGRES_MODULE);
import {randomBytes} from 'node:crypto';import {spawn} from 'node:child_process';import {existsSync,readFileSync,writeFileSync} from 'node:fs';
const stage=process.env.HMS_SEG_STAGE,tag=process.env.HMS_SEG_TAG,dataDir='/tmp/hms_test_perf_'+tag,db='hms_test_perf_'+tag,pwFile=dataDir+'.pw',port=Number(process.env.HMS_SEG_PORT??58261);
const first=stage==='1';if(first&&existsSync(pwFile))throw new Error('tag reused');
const password=first?randomBytes(24).toString('hex'):readFileSync(pwFile,'utf8');if(first)writeFileSync(pwFile,password);
const pg=new EmbeddedPostgres({databaseDir:dataDir,port,user:'hms_test',password,persistent:true,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
let code=1;
try{if(first)await pg.initialise();await pg.start();if(first)await pg.createDatabase(db);
 code=await new Promise(res=>{const c=spawn(process.execPath,['test-real-postgres/wl-seg'+stage+'.mjs'],{stdio:'inherit',env:{...process.env,HMS_SETUP_DATABASE_URL:`postgresql://hms_test:${password}@127.0.0.1:${port}/${db}?schema=public`,HMS_TEST_PG_DATA:dataDir}});c.on('exit',x=>res(x??1))});
}finally{await pg.stop()}
process.exit(code);
