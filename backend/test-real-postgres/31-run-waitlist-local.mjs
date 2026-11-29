// Local launcher for waitlist.mjs local mode: disposable embedded cluster named as that script requires. Never a hosted DB.
const {default:EmbeddedPostgres}=await import(process.env.HMS_EMBEDDED_POSTGRES_MODULE);
import {randomBytes} from 'node:crypto';import {spawn} from 'node:child_process';
const password=randomBytes(24).toString('hex'),port=Number(process.env.HMS_WAITLIST_PG_PORT??58231),tag=Date.now(),dataDir='/tmp/hms_test_perf_'+tag,db='hms_test_perf_'+tag;
const pg=new EmbeddedPostgres({databaseDir:dataDir,port,user:'hms_test',password,persistent:true,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
let code=1;
try{await pg.initialise();await pg.start();await pg.createDatabase(db);
 code=await new Promise(res=>{const c=spawn(process.execPath,['test-real-postgres/waitlist.mjs'],{stdio:'inherit',env:{...process.env,HMS_SETUP_DATABASE_URL:`postgresql://hms_test:${password}@127.0.0.1:${port}/${db}?schema=public`,HMS_TEST_PG_DATA:dataDir,HMS_SETUP_ARTIFACTS:process.env.HMS_SETUP_ARTIFACTS,HMS_SETUP_REPORT:process.env.HMS_SETUP_REPORT}});c.on('exit',x=>res(x??1))});
}finally{await pg.stop()}
process.exit(code);
