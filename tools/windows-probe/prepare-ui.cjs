'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const base=__dirname,root=path.resolve(process.cwd()),frontend=path.join(base,'frontend'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(process.platform,'win32');assert.equal(process.env.GITHUB_ACTIONS,'true');fs.mkdirSync(frontend);assert.equal(JSON.parse(fs.readFileSync(path.join(root,'frontend','package.json'),'utf8')).scripts.build,'tsc -b && vite build');
for(const n of ['package.json','package-lock.json','src','index.html','tsconfig.json','vite.config.ts'])fs.cpSync(path.join(root,'frontend',n),path.join(frontend,n),{recursive:true});
const nodeFolder=path.resolve(base,'..','node-archive','node-v22.23.5-win-x64');
const npm=path.join(nodeFolder,'node_modules','npm','bin','npm-cli.js'),cache=path.join(base,'browser-cache');
const env={...process.env,VITE_PUBLIC_DEMO:'true',PLAYWRIGHT_BROWSERS_PATH:cache,PATH:nodeFolder+';'+process.env.PATH};
function run(args,timeout){const r=spawnSync(process.execPath,args,{cwd:frontend,env,stdio:'inherit',timeout,windowsHide:true});assert.ok(!r.error&&r.status===0,'Bounded frontend preparation failed');}
run([npm,'ci','--ignore-scripts','--no-fund'],180000);run([npm,'run','build'],120000);run([path.join(frontend,'node_modules','playwright','cli.js'),'install','chromium'],180000);
process.env.PLAYWRIGHT_BROWSERS_PATH=cache;const {chromium}=require(path.join(frontend,'node_modules','playwright'));
const files={};function walk(dir,relative=''){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const n=path.posix.join(relative,e.name);if(e.isDirectory())walk(path.join(dir,e.name),n);else{assert.ok(e.isFile());files[n]=hash(fs.readFileSync(path.join(dir,e.name)));}}}walk(path.join(frontend,'dist'));assert.ok(files['index.html']);for(const n of Object.keys(files).filter(n=>/\.(html|js|css)$/.test(n))){const text=fs.readFileSync(path.join(frontend,'dist',n),'utf8');assert.ok(!/(?:https?:)?\/\/(?:fonts\.(?:googleapis|gstatic)\.com|[^\s\"']*(?:cdn|analytics)[^\s\"']*)/i.test(text),'External runtime host refused');} 
fs.writeFileSync(path.join(base,'frontend-build.json'),JSON.stringify({files,playwrightVersion:require(path.join(frontend,'node_modules','playwright','package.json')).version,chromiumSha256:hash(fs.readFileSync(chromium.executablePath())),browserPinning:'lockfile Playwright browser revision, executable hash captured at preparation; no independent upstream browser checksum'}));
