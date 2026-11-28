import test from 'node:test';
import assert from 'node:assert/strict';
import { privateTarget, rootedTarget } from './platform-path.mjs';
const reject = (root, target, platform) => assert.throws(() => privateTarget(root, target, platform));
test('Windows local absolute sibling and other drive, Unicode and spaces', () => {
  assert.equal(privateTarget('C:\\Repo', 'C:\\RepoOther\\تجربة space', 'win32'), 'C:\\RepoOther\\تجربة space');
  assert.equal(privateTarget('C:/Repo', 'D:/private/demo', 'win32'), 'D:\\private\\demo');
  assert.equal(privateTarget('C:/Repo/', 'C:/private/../safe/demo', 'win32'), 'C:\\safe\\demo');
});
test('Windows repository containment uses separators and case', () => {
  for (const target of ['C:\\Repo', 'c:\\repo\\', 'C:/REPO/data', 'C:/private/../Repo/data', 'C:/Repo/../Repo']) reject('C:\\Repo', target, 'win32');
});
test('Windows roots, relative drives, UNC, namespace and aliases refused', () => {
  for (const target of ['C:\\', 'D:/', 'C:relative', '\\private', '../private', '\\\\server\\share\\demo', '\\\\?\\C:\\demo', '\\\\?\\UNC\\server\\share\\demo', 'C:/private.', 'C:/private /data', 'C:/private/file:stream', 'C:/AUX/file', 'C:/com1.txt', 'C:/data/*', 'C:/data/line\nbreak']) reject('C:\\Repo', target, 'win32');
});
test('POSIX normal sibling/parent accepted, repository/descendant/root refused', () => {
  for (const platform of ['linux', 'darwin']) {
    assert.equal(privateTarget('/srv/repo', '/srv/repo-other/demo', platform), '/srv/repo-other/demo');
    assert.equal(privateTarget('/srv/repo', '/srv', platform), '/srv');
    for (const target of ['/', '/srv/repo', '/srv/repo/', '/srv/repo/data', '/srv/private/../repo/data', 'relative', '']) reject('/srv/repo', target, platform);
  }
});
test('invalid platform and types refused', () => {
  reject('/repo', '/safe', 'other');reject('/repo', null, 'linux');
});

test('mixed slashes, nonASCII case and long paths have fixed reasons without echoes',()=>{
  assert.equal(privateTarget('C:/Repo','C:\\safe/mixed','win32'),'C:\\safe\\mixed');
  for(const [target,reason] of [['C:/İ/private','nonascii-case-unsupported'],['C:/é/private','nonascii-case-unsupported'],['C:/'+ 'x'.repeat(260),'long-path-unsupported']]) {
    assert.throws(()=>privateTarget('C:/Repo',target,'win32'),error=>error.code==='HMS_PATH_BOUNDARY'&&error.reason===reason&&error.message===reason&&!error.message.includes(target));
  }
});
test('POSIX differential existing five guard decisions',()=>{
  const roots=['/repo','/srv/repo','/tmp/تجربة'];
  const targets=['/','/repo','/repo/data','/repo-other','/srv','/srv/repo','/srv/repo/data','/srv/repo-other','/tmp/تجربة','/tmp/تجربة/data','/tmp/تجربة-other','/private/line\nbreak'];
  for(const root of roots)for(const target of targets){
    for(const forbidRoot of [true,false]){
      const oldAllowed=target!==root&&!target.startsWith(root+'/')&&(!forbidRoot||target!=='/');
      let allowed=true;try{privateTarget(root,target,'linux',{forbidRoot});}catch{allowed=false;}
      assert.equal(allowed,oldAllowed,root+' vs '+target);
    }
  }
});

test('POSIX rooted manifest differential',()=>{
 for(const root of ['/repo','/srv/repo'])for(const target of ['/repo','/repo/file','/repo-other/file','/srv/repo/file','/srv/repo','/srv/repo-other/file']){
   let allowed=true;try{rootedTarget(root,target,'linux');}catch{allowed=false;}
   assert.equal(allowed,target.startsWith(root+'/'));
 }
});
