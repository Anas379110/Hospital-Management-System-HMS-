// Checkout install identity evidence against independently materialized exact tarballs.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const [root,stage,mode]=process.argv.slice(2);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
if(mode==='config'){
 const original=read(path.join(root,'backend/tsconfig.json')),adapted=read(path.join(root,'backend/tsconfig-r19.json'));
 assert.equal(Object.hasOwn(original.compilerOptions,'rootDir'),false);
 assert.equal(adapted.compilerOptions.rootDir,'.');delete adapted.compilerOptions.rootDir;assert.deepEqual(adapted,original);
}else{
 for(const [name,prefix,files]of [['prisma','provisioning',['package.json','build/index.js']],['@prisma/client','backend',['package.json','default.js','runtime/library.js']]]){
  const checkout=path.join(root,'backend/node_modules',name),verified=path.join(stage,'materialized',prefix,'node_modules',name);
  assert.equal(read(path.join(checkout,'package.json')).version,'5.22.0');
  function compare(dir,relative=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const rel=path.join(relative,e.name),p=path.join(dir,e.name);assert.equal(fs.lstatSync(p).isSymbolicLink(),false);if(e.isDirectory())compare(p,rel);else {assert.equal(e.isFile(),true);assert.deepEqual(fs.readFileSync(path.join(checkout,rel)),fs.readFileSync(p));}}}
  compare(verified);
 }
 process.stdout.write('5.22.0-cli-and-client-lock-exact');
}
