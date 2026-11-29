// Assembly only. No installation, process launch, database or data-directory writes.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';

const hash = b => createHash('sha256').update(b).digest('hex');
function relativeName(name) {
  assert.equal(typeof name, 'string');
  assert.ok(name.length && !name.includes('\\') && !name.includes(':'));
  assert.ok(name.split('/').every(p => p && p !== '.' && p !== '..'));
  assert.ok(!/[\x00-\x1f<>"|?*]/.test(name));
  for (const part of name.split('/')) {
    assert.ok(!/[ .]$/.test(part), 'Windows trailing dot/space refused');
    assert.ok(!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part), 'Windows reserved name refused');
  }
  return name;
}
function realDirectory(dir) {
  const resolved = path.resolve(dir);
  assert.equal(fs.realpathSync(resolved), resolved, 'Aliased input refused');
  assert.ok(fs.lstatSync(resolved).isDirectory());
  return resolved;
}
function contained(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
}
function inventory(root) {
  const rows = [];
  function walk(dir, prefix = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const name = relativeName(prefix + entry.name), file = path.join(dir, entry.name);
      const stat = fs.lstatSync(file);
      assert.ok(!stat.isSymbolicLink(), 'Links refused');
      if (stat.isDirectory()) walk(file, name + '/');
      else {
        assert.ok(stat.isFile(), 'Non-file input refused');
        assert.equal(stat.nlink, 1, 'Hardlinked input refused');
        const bytes = fs.readFileSync(file);
        rows.push({ path: name, bytes: bytes.length, sha256: hash(bytes) });
      }
    }
  }
  walk(root);
  return rows.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
export function assemble({ input, output, sourceTree, buildIdentity, expectedFiles }) {
  assert.match(sourceTree, /^[a-f0-9]{40}$/);
  assert.match(buildIdentity, /^[a-zA-Z0-9._-]{1,80}$/);
  const src = realDirectory(input), dest = path.resolve(output);
  assert.ok(!fs.existsSync(dest), 'Fresh output required');
  const parent = realDirectory(path.dirname(dest));
  assert.ok(!contained(src, dest) && !contained(dest, src), 'Disjoint roots required');
  assert.ok(!contained(src, parent), 'Output under input refused');
  const before = inventory(src);
  assert.ok(before.length, 'Empty kit refused');
  assert.ok(Array.isArray(expectedFiles), 'Explicit approved inventory required');
  assert.deepEqual(before, expectedFiles, 'Missing, extra or changed input path');
  const names = new Map();
  for (const row of before) {
    for (let i=1; i<=row.path.split('/').length; i++) {
      const part=row.path.split('/').slice(0,i).join('/'), folded=part.toLowerCase();
      assert.ok(!names.has(folded) || names.get(folded)===part, 'Windows case collision refused');
      names.set(folded,part);
    }
    assert.ok(!row.path.split('/').some(p => /^(?:\.git|\.env(?:\..*)?|pgdata|browser-cache|node-archive|pg-archive)$/i.test(p)), 'Private or staging input refused');
    assert.ok(!/(?:^|\/)(?:config\.json|recovery-key|manifest\.json)$/i.test(row.path), 'Reserved input refused');
    assert.ok(!/(?:^|\/)(?:start|stop|check)\.cmd$/i.test(row.path), 'Launch wrappers prohibited in assembly slice');
    assert.ok(!/\.(?:log|zip|dump|backup)$/i.test(row.path), 'Archive or private artifact refused');
  }
  // No automatic cleanup on failure: preserve partial output for inspection.
  fs.mkdirSync(dest);
  for (const row of before) {
    const from = path.join(src, ...row.path.split('/')), to = path.join(dest, ...row.path.split('/'));
    const stat = fs.lstatSync(from);
    assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
    const bytes = fs.readFileSync(from);
    assert.equal(bytes.length, row.bytes);
    assert.equal(hash(bytes), row.sha256, 'Input changed during assembly');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, bytes, { flag: 'wx' });
  }
  assert.deepEqual(inventory(src), before, 'Input changed during assembly');
  assert.deepEqual(inventory(dest), before, 'Copied byte inventory differs');
  const manifest = { format: 1, qualification: 'assembly-only-not-runnable-qualification', sourceTree, buildIdentity, files: before };
  fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return manifest;
}
