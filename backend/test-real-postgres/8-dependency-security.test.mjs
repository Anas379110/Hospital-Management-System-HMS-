// Regression checks for the narrow backend transitive patch, no database or network.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const require=createRequire(import.meta.url),qs=require(process.env.HMS_SECURITY_TEST_QS??'qs');
test('hostile isBuffer property cannot make query serialization call a non-function',()=>{
 const input=JSON.parse('{"a":{"constructor":{"isBuffer":"x"}}}');
 assert.equal(qs.stringify(input),'a%5Bconstructor%5D%5BisBuffer%5D=x');
});
test('comma arrays obey configured arrayLimit for bracket keys',()=>{
 assert.throws(()=>qs.parse('a[]=1,2,3,4',{comma:true,arrayLimit:3,throwOnLimitExceeded:true}),RangeError);
});
test('Express extended parsing semantics remain supported',()=>{
 assert.deepEqual(qs.parse('doctor_id=fictional&page=2&nested[x]=y',{allowPrototypes:true}),{doctor_id:'fictional',page:'2',nested:{x:'y'}});
});
test('uuid is no longer carried by the installed dependency tree',()=>{
 // @nestjs/schedule 4 pulled in uuid, which needed an override. Schedule 6 does not,
 // so the override was removed. Fail if a later change brings uuid back unreviewed.
 assert.throws(()=>require.resolve('uuid'),{code:'MODULE_NOT_FOUND'});
});
