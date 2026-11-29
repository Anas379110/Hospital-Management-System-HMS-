import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {safeName,checkNames,destinationPaths,packageMembers,verifyIntegrity,verifyEngine,verifyArchive,recipeEvidence,lockRecipe,pins,parsePax,canonical,compareLegacyPax} from './recipe.mjs';
const integrity=b=>'sha512-'+createHash('sha512').update(b).digest('base64');
const fails=(fn,code)=>assert.throws(fn,e=>e.code===code);
function tar(entries) {
  const parts=[];
  for(const {name,body='',type='0'} of entries) {
    const b=Buffer.from(body),h=Buffer.alloc(512);h.write(name,0,100);h.write('0000644\0',100);h.write('0000000\0',108);h.write('0000000\0',116);h.write(b.length.toString(8).padStart(11,'0')+'\0',124);h.write('00000000000\0',136);h.fill(32,148,156);h[156]=type.charCodeAt(0);h.write('ustar\0',257);let sum=[...h].reduce((a,b)=>a+b,0);h.write(sum.toString(8).padStart(6,'0')+'\0 ',148);parts.push(h,b,Buffer.alloc((512-b.length%512)%512));
  }
  return Buffer.concat([...parts,Buffer.alloc(1024)]);
}
const pack=entries=>gzipSync(tar(entries));
const valid=[{name:'root/package.json',body:'{}'},{name:'root/README.md',body:'license fixture'}];
test('verified archive yields canonical bytes plus explicit directories',()=>{const b=pack([...valid,{name:'root/empty/',type:'5'}]);const rows=packageMembers(b,integrity(b));assert.deepEqual(rows.map(x=>x.path),['README.md','empty','package.json']);assert.equal(rows[1].kind,'directory');assert.equal(rows[0].data.toString(),'license fixture');});
for(const name of ['../x','/absolute','root/../x','root/NUL','root/a.','root/a ','root/a:b','root/a\\b'])test('name refusal '+name,()=>{const b=pack([...valid,{name}]);fails(()=>packageMembers(b,integrity(b)),'name');});
for(const type of ['1','2','3','4','6','L'])test('unsafe tar type '+type,()=>{const b=pack([...valid,{name:'root/x',type}]);fails(()=>packageMembers(b,integrity(b)),'tar-type');});
test('tar duplicate path',()=>{const b=pack([...valid,valid[0]]);fails(()=>packageMembers(b,integrity(b)),'duplicate');});
test('tar directory case collision',()=>{const b=pack([...valid,{name:'root/Dir/a'},{name:'root/dir/b'}]);fails(()=>packageMembers(b,integrity(b)),'collision');});
test('tar two roots',()=>{const b=pack([...valid,{name:'other/a'}]);fails(()=>packageMembers(b,integrity(b)),'tar-root');});
test('tar file used as parent',()=>{const b=pack([...valid,{name:'root/a'},{name:'root/a/x'}]);fails(()=>packageMembers(b,integrity(b)),'file-parent');});
test('tar checksum corrupt',()=>{const t=tar(valid);t[0]=90;const b=gzipSync(t);fails(()=>packageMembers(b,integrity(b)),'tar-checksum');});
test('tar trailing nonzero',()=>{const b=gzipSync(Buffer.concat([tar(valid),Buffer.from('x')]));fails(()=>packageMembers(b,integrity(b)),'tar-trailing');});
test('tar terminator required',()=>{const b=gzipSync(tar(valid).subarray(0,-1024));fails(()=>packageMembers(b,integrity(b)),'tar-end');});
test('integrity corrupt rejected before decompression',()=>fails(()=>packageMembers(Buffer.from('x'),integrity(Buffer.from('y'))),'integrity-mismatch'));
test('invalid gzip',()=>{const b=Buffer.from('not gzip');fails(()=>packageMembers(b,integrity(b)),'decompression');});
test('missing package json',()=>{const b=pack([{name:'root/a'}]);fails(()=>packageMembers(b,integrity(b)),'package-json');});
test('destination length conservative',()=>{assert.deepEqual(destinationPaths('C:\\hms',['a/b']),['C:\\hms\\a\\b']);fails(()=>destinationPaths('C:\\'+'a'.repeat(235),['abc']),'path-length');fails(()=>destinationPaths('\\\\host\\share',['a']),'destination');});
test('name and collision typed checks',()=>{fails(()=>safeName('bad?'),'name');fails(()=>checkNames(['Dir/a','dir/b']),'collision');});
test('engine published pin distinct from npm integrity',()=>{fails(()=>verifyEngine('schema-engine.exe',Buffer.from('x'),Buffer.from('x'),'0'.repeat(64)+' ./windows/schema-engine.exe\n'),'published-checksum');fails(()=>verifyEngine('query_engine.dll.node',Buffer.from('x'),Buffer.from('x'),pins.engines[1].sha256+' ./windows/query_engine.dll.node\n'),'engine-bytes');fails(()=>verifyEngine('bad',Buffer.alloc(0),Buffer.alloc(0),''),'engine-name');});
test('archive pin required before extraction adapter',()=>fails(()=>verifyArchive('node',Buffer.from('x')),'archive-bytes'));
function lock() {
 const entry=(version='1.0.0',more={})=>({version,resolved:'https://registry.npmjs.org/example/-/example-1.0.0.tgz',integrity:integrity(Buffer.from('fixture')),...more});
 const result={lockfileVersion:3,packages:{'':{dependencies:{a:'1'}},'node_modules/a':entry('1',{dependencies:{b:'1'},optionalDependencies:{linux:'1'}}),'node_modules/a/node_modules/b':entry('1'),'node_modules/linux':entry('1',{os:['linux'],optional:true}),'node_modules/prisma':entry('5.22.0'),'node_modules/@prisma/client':entry('5.22.0'),'node_modules/@prisma/engines-version':entry('5.22.0-44.'+pins.engineCommit)}};for(const [key,p]of Object.entries(result.packages))if(key){const name=key.slice(key.lastIndexOf('node_modules/')+13);p.resolved='https://registry.npmjs.org/'+name+'/-/'+name.split('/').at(-1)+'-'+p.version+'.tgz';}return result;
}
test('lock placement and target filters, no re-resolve',()=>{const r=lockRecipe(lock());assert.deepEqual(r.production.map(x=>x.path),['node_modules/a','node_modules/a/node_modules/b']);assert.deepEqual(r.skipped,['node_modules/linux']);assert.equal(r.distribution,'blocked');});
test('lock unresolved optional is a blocker',()=>{const l=lock();delete l.packages['node_modules/linux'];fails(()=>lockRecipe(l),'unresolved-edge');});
test('lock required unsupported platform',()=>{const l=lock();l.packages['node_modules/a'].os=['linux'];fails(()=>lockRecipe(l),'platform-required');});
test('lock node arch filter negative',()=>{const l=lock();l.packages['node_modules/a'].cpu=['!x64'];fails(()=>lockRecipe(l),'platform-required');});
test('lock link refused',()=>{const l=lock();l.packages['node_modules/a'].link=true;fails(()=>lockRecipe(l),'lock-entry');});
test('lock Prisma version skew',()=>{const l=lock();l.packages['node_modules/@prisma/client'].version='6';fails(()=>lockRecipe(l),'prisma-version');});
test('lock engine commit mismatch',()=>{const l=lock();l.packages['node_modules/@prisma/engines-version'].version='other';fails(()=>lockRecipe(l),'engine-version');});
test('evidence hashes manifest separately, runtime unset',()=>{const r=recipeEvidence({sourceTree:'a'.repeat(40),backendLock:Buffer.from('b'),frontendLock:Buffer.from('f'),inventory:[],manifest:Buffer.from('{}')});assert.match(r.manifestSha256,/^[a-f0-9]{64}$/);assert.equal(r.processVersions,null);assert.equal(r.distribution,'blocked');});

test('known npm git global comment is inert',()=>{const b=pack([{name:'pax_global_header',type:'g',body:'52 comment='+'a'.repeat(40)+'\n'},...valid]);assert.equal(packageMembers(b,integrity(b)).length,2);});
test('pax path override rejected',()=>{const b=pack([{name:'pax_global_header',type:'g',body:'20 path=../../bad\n'},...valid]);fails(()=>packageMembers(b,integrity(b)),'pax-global');});

function paxRecord(key,value){let n=key.length+value.length+4;while(true){const s=n+' '+key+'='+value+'\n';if(Buffer.byteLength(s)===n)return s;n=Buffer.byteLength(s);}}
test('PAX allowed times and vendor metadata inert',()=>{const body=paxRecord('mtime','1.25')+paxRecord('NODETAR.package.main','../../ignored');const b=pack([{name:'PaxHeader/root/package.json',type:'x',body},...valid]);const r=packageMembers(b,integrity(b));assert.deepEqual(r.map(x=>x.path),['README.md','package.json']);assert.equal(r[1].data.toString(),'{}');});
for(const key of ['path','linkpath','size','uid','gid','uname','gname','charset','hdrcharset','comment','GNU.foo','SCHILY.foo'])test('PAX forbidden '+key,()=>fails(()=>parsePax(Buffer.from(paxRecord(key,'x'))),'pax-key'));
test('PAX exact byte length',()=>fails(()=>parsePax(Buffer.from('99 mtime=1\n')),'pax-length'));
test('PAX duplicate key',()=>fails(()=>parsePax(Buffer.from(paxRecord('mtime','1')+paxRecord('mtime','2'))),'pax-duplicate'));
test('PAX numeric times only',()=>fails(()=>parsePax(Buffer.from(paxRecord('mtime','NaN'))),'pax-time'));
test('PAX missing following entry',()=>{const b=pack([{name:'PaxHeader/a',type:'x',body:paxRecord('mtime','1')}]);fails(()=>packageMembers(b,integrity(b)),'pax-follow');});
test('PAX cannot precede another metadata header',()=>{const b=pack([{name:'PaxHeader/a',type:'x',body:paxRecord('mtime','1')},{name:'PaxHeader/b',type:'x',body:paxRecord('mtime','1')},...valid]);fails(()=>packageMembers(b,integrity(b)),'pax-follow');});
test('PAX can precede directory',()=>{const b=pack([{name:'PaxHeader/a',type:'x',body:paxRecord('atime','-2.5')},{name:'root/empty/',type:'5'},...valid]);assert.equal(packageMembers(b,integrity(b))[1].kind,'directory');});
test('invalid utf8 name refused',()=>{const t=tar(valid);t[0]=255;t.fill(32,148,156);const sum=[...t.subarray(0,512)].reduce((a,b)=>a+b,0);t.write(sum.toString(8).padStart(6,'0')+'\0 ',148);const b=gzipSync(t);fails(()=>packageMembers(b,integrity(b)),'utf8');});
test('non-NFC name refused',()=>fails(()=>safeName('e\u0301.txt'),'unicode-normalization'));
test('registry different package fails',()=>{const l=lock();l.packages['node_modules/a'].resolved='https://registry.npmjs.org/other/-/other-1.tgz';fails(()=>lockRecipe(l),'registry');});
test('published checksum exact filename and single line',()=>{for(const tail of [' ./windows/wrong\n',' ./windows/schema-engine.exe\nextra',''])fails(()=>verifyEngine('schema-engine.exe',Buffer.alloc(0),Buffer.alloc(0),pins.engines[0].sha256+tail),'published-checksum');});
test('canonical object key order independent and evidence rows sorted',()=>{assert.equal(canonical({z:1,a:2}),canonical({a:2,z:1}));const a={sourceTree:'a'.repeat(40),backendLock:Buffer.from('b'),frontendLock:Buffer.from('f'),manifest:Buffer.from('{}')};assert.equal(recipeEvidence({...a,inventory:[{path:'z',bytes:1},{path:'a',bytes:2}]}).inventorySha256,recipeEvidence({...a,inventory:[{bytes:2,path:'a'},{bytes:1,path:'z'}]}).inventorySha256);});

test('legacy compare helper never changes raw name or size',()=>{const body=Buffer.from(paxRecord('path','root/package.json')+paxRecord('size','2')+paxRecord('uid','123')+paxRecord('SCHILY.dev','1'));assert.equal(compareLegacyPax(body,'root/package.json',2).path,'root/package.json');fails(()=>compareLegacyPax(body,'root/other',2),'pax-path-mismatch');fails(()=>compareLegacyPax(body,'root/package.json',3),'pax-size-mismatch');});
for(const key of ['SCHILY.xattr.a','SCHILY.acl.a','SCHILY.unknown','linkpath','comment','GNU.path'])test('legacy forbidden '+key,()=>fails(()=>compareLegacyPax(Buffer.from(paxRecord(key,'x')),'root/a',1),'pax-key'));
test('nonexception integrity cannot enable legacy PAX from metadata',()=>{const b=pack([{name:'PaxHeader/a',type:'x',body:paxRecord('path','root/package.json')+paxRecord('size','2')},...valid]);fails(()=>packageMembers(b,integrity(b)),'pax-key');});
