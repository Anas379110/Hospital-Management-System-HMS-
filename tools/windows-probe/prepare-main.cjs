'use strict';
// Disposable explicit layout. No production configuration change.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const base=__dirname,source=path.join(base,'deps'),dest=path.join(base,'bootstrap-deps');
assert.equal(process.platform,'win32');assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(fs.existsSync(dest),false);fs.mkdirSync(dest);
for(const name of ['src','prisma','package.json','package-lock.json','tsconfig.json','nest-cli.json'])fs.cpSync(path.join(source,name),path.join(dest,name),{recursive:true});
assert.equal(fs.existsSync(path.join(dest,'tsconfig.build.json')),false);
const config=JSON.parse(fs.readFileSync(path.join(source,'tsconfig.json'),'utf8'));
assert.equal(Object.hasOwn(config.compilerOptions,'rootDir'),false);
const staged=structuredClone(config);staged.compilerOptions.rootDir='.';
const check=structuredClone(staged);delete check.compilerOptions.rootDir;assert.deepEqual(check,config);
const pkg=JSON.parse(fs.readFileSync(path.join(dest,'package.json'),'utf8'));
assert.equal(pkg.scripts['start:prod'],'node dist/src/main.js');
function files(dir,relative='') {return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const name=path.join(relative,e.name);return e.isDirectory()?files(path.join(dir,e.name),name):[name];});}
const inputs=files(dest);assert.ok(inputs.filter(f=>f.endsWith('.ts')).every(f=>f.startsWith('src'+path.sep)));
const sourceHash=crypto.createHash('sha256');for(const f of inputs.sort()){sourceHash.update(f.replaceAll('\\','/'));sourceHash.update(fs.readFileSync(path.join(dest,f)));}
fs.writeFileSync(path.join(dest,'tsconfig.json'),JSON.stringify(staged,null,2)+'\n');
fs.symlinkSync(path.join(source,'node_modules'),path.join(dest,'node_modules'),'junction');
const build=spawnSync(process.execPath,[path.join(source,'node_modules','@nestjs','cli','bin','nest.js'),'build'],{cwd:dest,stdio:'inherit',timeout:120000,windowsHide:true});
assert.ok(!build.error&&build.status===0,'Explicit layout build failed');
assert.ok(fs.existsSync(path.join(dest,'dist','src','main.js')));
assert.equal(fs.existsSync(path.join(dest,'dist','main.js')),false);
fs.writeFileSync(path.join(base,'bootstrap-layout.json'),JSON.stringify({rootDirOnlyChange:true,startProdScriptVerified:true,noStrayTypescript:true,sourceInputsSha256:sourceHash.digest('hex'),stagedConfigSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(dest,'tsconfig.json'))).digest('hex')}));
