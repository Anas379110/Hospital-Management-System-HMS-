'use strict';
const assert=require('node:assert/strict'),net=require('node:net');

function endpoint(text){
  const match=/^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(text);assert.ok(match);
  const address=match[1]||match[2];assert.ok(net.isIP(address));const port=Number(match[3]);assert.ok(Number.isSafeInteger(port)&&port>=0&&port<=65535);return {address,port};
}
function parse(text){
  assert.equal(typeof text,'string');const rows=[];let header=false;
  for(const line of text.split(/\r?\n/)){
    const trimmed=line.trim();if(!trimmed)continue;
    if(trimmed==='Active Connections')continue;
    if(/^Proto\s+Local Address\s+Foreign Address\s+State\s+PID$/.test(trimmed)){assert.equal(header,false);header=true;continue;}
    const fields=trimmed.split(/\s+/);assert.equal(header,true);if(fields[0]==='UDP')continue;assert.equal(fields[0],'TCP');
    assert.equal(fields.length,5);const local=endpoint(fields[1]);endpoint(fields[2]);assert.match(fields[3],/^[A-Z_0-9]+$/);assert.match(fields[4],/^\d+$/);const pid=Number(fields[4]);assert.ok(Number.isSafeInteger(pid)&&pid>=0);
    rows.push({...local,pid,listening:fields[3]==='LISTEN'||fields[3]==='LISTENING'});
  }
  assert.equal(header,true);assert.ok(rows.length>0);const listeners=rows.filter(r=>r.listening);
  // PostgreSQL is live throughout the bootstrap, a non-vacuous OS parser control.
  assert.ok(listeners.some(r=>r.address==='127.0.0.1'&&r.port===55773));return listeners;
}
function inspect(rows,mode,pid){
  const portRows=rows.filter(r=>r.port===55775);
  if(mode==='pre')return {portFree:portRows.length===0};
  if(mode==='running'){
    const owned=rows.filter(r=>r.pid===pid);
    return {pidOwnsPort:portRows.length===1&&portRows[0].pid===pid,loopbackOnly:owned.length===1&&owned[0].address==='127.0.0.1'&&owned[0].port===55775};
  }
  assert.equal(mode,'post');return {portClosed:portRows.length===0};
}
module.exports={parse,inspect};
