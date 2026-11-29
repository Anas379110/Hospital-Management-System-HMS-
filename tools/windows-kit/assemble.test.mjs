import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { assemble } from './assemble.mjs';
function fixture(fn) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'hms-kit-fixture-'));
  const input = path.join(root, 'input'), output = path.join(root, 'output');
  fs.mkdirSync(input);
  const write = (name, bytes='fictional fixture') => { const p=path.join(input,name); fs.mkdirSync(path.dirname(p), {recursive:true}); fs.writeFileSync(p,bytes); };
  function expected() {
    const rows=[];
    function walk(dir,prefix='') { for(const e of fs.readdirSync(dir,{withFileTypes:true})) { const name=prefix+e.name,file=path.join(dir,e.name); if(e.isDirectory())walk(file,name+'/');else { const b=fs.readFileSync(file); rows.push({path:name,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')}); } } }
    walk(input); return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  }
  try { fn({ root,input,output,write,expected,run: extra => assemble({input, output, sourceTree:'a'.repeat(40),buildIdentity:'fixture',expectedFiles:expected(),...extra}) }); }
  finally { fs.rmSync(root,{recursive:true,force:true}); }
}
test('byte exact independent copy, canonical manifest and input unchanged', () => fixture(({input,output,write,run}) => {
  write('backend/dist/src/main.js','console.log(1);'); write('frontend/dist/عربي.html','اختبار');
  const result=run(); assert.equal(result.files.length,2); assert.equal(result.files[0].path,'backend/dist/src/main.js');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output,'manifest.json'))),result);
  fs.writeFileSync(path.join(input,'backend/dist/src/main.js'),'changed');
  assert.equal(fs.readFileSync(path.join(output,'backend/dist/src/main.js'),'utf8'),'console.log(1);');
}));
test('existing output retained without overwrite',()=>fixture(({output,write,run})=>{write('a');fs.mkdirSync(output);fs.writeFileSync(path.join(output,'keep'),'retain');assert.throws(run);assert.equal(fs.readFileSync(path.join(output,'keep'),'utf8'),'retain');}));
test('nested output rejected before write',()=>fixture(({input,write,run})=>{write('a');assert.throws(()=>run({output:path.join(input,'out')}));assert.ok(!fs.existsSync(path.join(input,'out')));}));
for (const name of ['.env','.env.local','.git/config','pgdata/a','config.json','recovery-key','manifest.json','browser-cache/a','a.log','a.zip','x.dump'])
  test('refuse forbidden input '+name,()=>fixture(({write,run,output})=>{write(name);assert.throws(run);assert.ok(!fs.existsSync(output));}));
test('case collision rejected before write',()=>fixture(({write,run,output})=>{write('A');write('a');assert.throws(run);assert.ok(!fs.existsSync(output));}));
test('symlink rejected before write',()=>fixture(({input,write,run,output})=>{write('a');fs.symlinkSync(path.join(input,'a'),path.join(input,'alias'));assert.throws(run);assert.ok(!fs.existsSync(output));}));
test('hardlink rejected before write',()=>fixture(({input,write,run,output})=>{write('a');fs.linkSync(path.join(input,'a'),path.join(input,'alias'));assert.throws(run);assert.ok(!fs.existsSync(output));}));
test('empty input rejected',()=>fixture(({run})=>assert.throws(run)));
test('invalid source identity rejected',()=>fixture(({write,run})=>{write('a');assert.throws(()=>run({sourceTree:'HEAD'}));}));

for(const name of ['START.cmd','STOP.cmd','CHECK.cmd','NUL.txt','x.','x ','CON','bad:name','bad?name']) test('Windows unsafe name '+name,()=>fixture(({write,run,output})=>{write(name);assert.throws(run);assert.ok(!fs.existsSync(output));}));
test('directory case collision refused',()=>fixture(({write,run})=>{write('Dir/a');write('dir/b');assert.throws(run);}));
test('explicit inventory refuses extra and missing paths',()=>fixture(({write,run,expected})=>{write('a');const files=expected();write('b');assert.throws(()=>run({expectedFiles:files}));assert.throws(()=>run({expectedFiles:files.concat({path:'missing',bytes:0,sha256:'0'.repeat(64)})}));}));
test('explicit inventory refuses changed bytes',()=>fixture(({write,run,expected})=>{write('a');const files=expected();write('a','other');assert.throws(()=>run({expectedFiles:files}));}));
test('canonical inventory uses full-path ordering',()=>fixture(({write,run})=>{write('a/x');write('a.txt');assert.deepEqual(run().files.map(x=>x.path),['a.txt','a/x']);}));
