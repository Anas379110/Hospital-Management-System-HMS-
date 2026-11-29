// Builtin-only entry boundary. No exception strings leave this process.
import fs from 'node:fs';import path from 'node:path';
const stage=process.argv[3],started=Date.now();
try{await import('./r19-download.mjs');}
catch(error){
 process.exitCode=1;
 try{
  const errorName=['TypeError','AbortError','TimeoutError','RangeError','Error'].includes(error?.name)?error.name:'other';
  const elapsedMs=Math.max(0,Date.now()-started),elapsed=elapsedMs<1000?'lt-1s':elapsedMs<10000?'lt-10s':elapsedMs<30000?'lt-30s':elapsedMs<180000?'lt-180s':'gte-180s';
  const result={format:1,complete:false,item:{id:'startup',index:null},phase:'startup',httpStatusClass:'none',errorName,networkCode:'other',bytesReceived:'zero',completedItems:[],tarballsCompleted:0,lastCompletedIndex:null,elapsed,contentLength:'unknown'};
  fs.writeFileSync(path.join(stage,'r19-download-diagnostic.json'),JSON.stringify(result)+'\n',{flag:'wx'});
 }catch{/* No overwrite of an existing terminal record. Exit remains nonzero. */}
}
