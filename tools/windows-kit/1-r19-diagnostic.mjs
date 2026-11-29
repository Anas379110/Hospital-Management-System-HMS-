// Fixed, bounded diagnostics. Never copy messages, URLs, paths or arbitrary codes.
export const itemIds=Object.freeze(['startup','tarball-setup','node','pg','schema-engine','schema-checksum','query-engine','query-checksum','tarball']);
export const phases=Object.freeze(['startup','fetch','status','read','cap','pin','gunzip','engine-verify','write','deadline']);
export const errorNames=Object.freeze(['TypeError','AbortError','TimeoutError','RangeError','Error','other']);
export const networkCodes=Object.freeze(['ENOTFOUND','ECONNRESET','ETIMEDOUT','EAI_AGAIN','ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','EPIPE','CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','CERT_REVOKED','CERT_UNTRUSTED','CERT_SIGNATURE_FAILURE','CERT_CHAIN_TOO_LONG','DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','ERR_TLS_CERT_ALTNAME_INVALID','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET','UND_ERR_ABORTED','UND_ERR_RESPONSE_STATUS_CODE','UND_ERR_REQ_CONTENT_LENGTH_MISMATCH','UND_ERR_RES_CONTENT_LENGTH_MISMATCH','other']);
const buckets=['zero','lt-4KiB','lt-1MiB','lt-40MiB','lt-400MiB','gte-400MiB'];
const need=x=>{if(!x)throw Error('diagnostic-validation');};
const choose=(x,a)=>{need(a.includes(x));return x;};
const keys=(x,a)=>{need(x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===a.length&&Object.keys(x).every(k=>a.includes(k)));};
export function projectItem(x){keys(x,['id','index']);const id=choose(x.id,itemIds);need(id==='tarball'?Number.isInteger(x.index)&&x.index>=0&&x.index<=193:x.index===null);return{id,index:x.index};}
export function bytesBucket(n){need(Number.isSafeInteger(n)&&n>=0);return n===0?'zero':n<4096?'lt-4KiB':n<1048576?'lt-1MiB':n<41943040?'lt-40MiB':n<419430400?'lt-400MiB':'gte-400MiB';}
const elapsedBuckets=['lt-1s','lt-10s','lt-30s','lt-180s','gte-180s'];
export function elapsedBucket(n){need(Number.isFinite(n)&&n>=0);return n<1000?'lt-1s':n<10000?'lt-10s':n<30000?'lt-30s':n<180000?'lt-180s':'gte-180s';}
export function projectDownload(x){
 keys(x,['format','complete','item','phase','httpStatusClass','errorName','networkCode','bytesReceived','completedItems','tarballsCompleted','lastCompletedIndex','elapsed','contentLength']);need(x.format===1&&typeof x.complete==='boolean');
 need(Array.isArray(x.completedItems)&&x.completedItems.length<=6);const completedItems=x.completedItems.map(v=>choose(v,['node','pg','schema-engine','schema-checksum','query-engine','query-checksum']));need(new Set(completedItems).size===completedItems.length);
 need(Number.isInteger(x.tarballsCompleted)&&x.tarballsCompleted>=0&&x.tarballsCompleted<=194);need(x.lastCompletedIndex===(x.tarballsCompleted===0?null:x.tarballsCompleted-1));
 return{format:1,complete:x.complete,item:projectItem(x.item),phase:choose(x.phase,phases),httpStatusClass:choose(x.httpStatusClass,['2xx','3xx','4xx','5xx','none']),errorName:choose(x.errorName,errorNames),networkCode:choose(x.networkCode,networkCodes),bytesReceived:choose(x.bytesReceived,buckets),completedItems,tarballsCompleted:x.tarballsCompleted,lastCompletedIndex:x.lastCompletedIndex,elapsed:choose(x.elapsed,elapsedBuckets),contentLength:choose(x.contentLength,['known','unknown','over-cap'])};
}
export function downloadState(clock=Date.now){
 let item={id:'node',index:null},phase='fetch',status='none',bytes=0,completedItems=[],tarballsCompleted=0,start=clock(),contentLength='unknown';
 return{
  item(id,index=null){item=projectItem({id,index});phase='fetch';status='none';bytes=0;start=clock();contentLength='unknown';},
  hold(){const saved={item:{...item},phase,status,bytes,start,contentLength};return()=>{({item,phase,status,bytes,start,contentLength}=saved);};},
  phase(x){phase=choose(x,phases);},
  status(n){status=Number.isInteger(n)&&n>=200&&n<600?Math.floor(n/100)+'xx':'none';},
  length(value,cap){contentLength=typeof value==='string'&&/^[0-9]{1,16}$/.test(value)?Number(value)>cap?'over-cap':'known':'unknown';},
  bytes(n){bytes=n;bytesBucket(n);},
  done(){if(item.id==='tarball'){need(item.index===tarballsCompleted);tarballsCompleted++;}else{need(!completedItems.includes(item.id));completedItems.push(item.id);}},
  result(complete,error){let name='other',code='other';try{name=errorNames.includes(error?.name)?error.name:'other';code=networkCodes.includes(error?.cause?.code)?error.cause.code:'other';}catch{}return projectDownload({format:1,complete,item,phase,httpStatusClass:status,errorName:name,networkCode:code,bytesReceived:bytesBucket(bytes),completedItems,tarballsCompleted,lastCompletedIndex:tarballsCompleted===0?null:tarballsCompleted-1,elapsed:elapsedBucket(Math.max(0,clock()-start)),contentLength});}
 };
}
export function projectChildStep(x){keys(x,['step','phase']);return{step:choose(x.step,['materialize','assemble','load']),phase:choose(x.phase,['validation','complete'])};}
export function projectChildExit(x){keys(x,['step','exitClass']);return{step:choose(x.step,['identity','download','materialize','npm','build','generate','assemble','load','signature','cleanup','report']),exitClass:choose(x.exitClass,['child-nonzero','wait-timeout-or-failed','process-control-failed','shared-budget-exhausted'])};}
export function readDownloadDiagnostic(text,state){
 if(state==='no-diagnostic')return{status:'no-diagnostic'};
 try{need(state==='present'&&typeof text==='string'&&Buffer.byteLength(text,'utf8')<=8192);return{status:'available',provenance:'child-reported',data:projectDownload(JSON.parse(text.replace(/^\uFEFF/,''))) };}catch{return{status:'diagnostic-unreadable'};}
}
