import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {packageMembers,compareLegacyPax,canonical,digest} from './recipe.mjs';
const real=JSON.parse(fs.readFileSync(new URL('./fixtures/legacy-pax.json',import.meta.url)));
const bytes=fs.readFileSync(new URL('./fixtures/legacy-package.tgz',import.meta.url));
test('exact frozen package7member hash/size/name regression',()=>{
 const rows=packageMembers(bytes,real.integrity);assert.equal(rows.filter(x=>x.kind==='file').length,real.affectedCount);
 for(const m of real.members){const row=rows.find(x=>x.path===m.rawName.split('/').slice(1).join('/'));assert.equal(row.bytes,m.rawSize);assert.equal(row.sha256,m.sha256);}
 assert.equal(digest(bytes),real.tarballSha256);
 const inv=rows.map(({data,...r})=>r);assert.match(digest(Buffer.from(canonical(inv))),/^[a-f0-9]{64}$/);
});
for(const m of real.members){
 test('real PAX equality '+m.rawName,()=>assert.deepEqual(compareLegacyPax(Buffer.from(m.xBodyHex,'hex'),m.rawName,m.rawSize),m.records));
 test('real PAX changed raw path '+m.rawName,()=>assert.throws(()=>compareLegacyPax(Buffer.from(m.xBodyHex,'hex'),m.rawName+'x',m.rawSize),e=>e.code==='pax-path-mismatch'));
 test('real PAX changed raw size '+m.rawName,()=>assert.throws(()=>compareLegacyPax(Buffer.from(m.xBodyHex,'hex'),m.rawName,m.rawSize+1),e=>e.code==='pax-size-mismatch'));
}
