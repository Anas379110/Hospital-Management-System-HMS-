import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
require('reflect-metadata');
function walk(path) {
  return readdirSync(path, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(join(path, entry.name)) : [join(path, entry.name)]);
}
const dist = join(root, 'dist/src');
if (!existsSync(dist)) throw new Error('Build backend before running the advisory metadata tripwire. Missing dist is not a pass.');
const controllers = walk(dist).filter(path => path.endsWith('.controller.js'));
if (!controllers.length) throw new Error('No compiled controllers found. Missing coverage is not a pass.');
let operations = 0;
const hits = [];
for (const file of controllers) for (const C of Object.values(require(file))) {
  if (typeof C !== 'function' || !Reflect.getMetadata('__controller__', C)) continue;
  for (const name of Object.getOwnPropertyNames(C.prototype)) {
    const fn = C.prototype[name];
    if (typeof fn !== 'function' || Reflect.getMetadata('method', fn) === undefined) continue;
    operations++;
    if (Reflect.getMetadata('__sse__', fn)) hits.push(`${C.name}.${name}: SSE`);
    const interceptors = [...(Reflect.getMetadata('__interceptors__', C) || []), ...(Reflect.getMetadata('__interceptors__', fn) || [])];
    if (interceptors.some(item => /File/.test(item.name))) hits.push(`${C.name}.${name}: file-named interceptor`);
  }
}
if (!operations) throw new Error('No route operations inspected. Empty coverage is not a pass.');
const expected = { '@nestjs/core': '11.2.12', '@nestjs/common': '11.2.12', 'file-type': '21.3.4' };
for (const [name, version] of Object.entries(expected)) {
  const installed = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));
  if (installed.version !== version) hits.push(`${name}: reviewed ${version}, installed ${installed.version}`);
}
if (hits.length) throw new Error(`Reopen advisory triage before merging. These are review markers/context drift, not proof of a vulnerability:\n${hits.join('\n')}`);
console.log(JSON.stringify({ controllerFiles: controllers.length, operations, hits, scope: 'Local compiled metadata tripwire only. Build freshness is the caller responsibility. Hosted package identity unattested; no vulnerability clearance.' }, null, 2));
