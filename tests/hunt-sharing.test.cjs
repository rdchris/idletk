const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const dir = path.join(__dirname, '..', 'IdleTK-Browser-Meter');

function sharing(context = {}) {
  const listener = { addListener() {} };
  const box = vm.createContext({ crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, AbortSignal,
    chrome: { runtime: { onInstalled: listener, onStartup: listener, onMessage: listener }, alarms: { onAlarm: listener } }, ...context });
  for (const file of ['database.js', 'shared-store.js', 'shared-github.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), box);
  }
  return box;
}
const run = { id: 's|Kardov', actor: 'Kardov', hunt: 'h', weapon: 'spectral_leaf', duration: 10000, damage: 65, date: 20, source: 'Capture' };

test('a stale checkpoint can add finality and Palace exclusion without rolling back damage', () => {
  const box = sharing();
  const old = { ...run, date: 30, duration: 100, damage: 2, finished: true, huntComplete: true, palace: true };
  for (const [a, b] of [[run, old], [old, run]]) {
    const row = box.sharedRun(a, b);
    assert.equal(row.duration, 10000);
    assert.equal(row.damage, 65);
    assert.ok(row.finished && row.huntComplete && row.palace);
  }
});
test('profile fields converge independently across out-of-order imports', () => {
  const box = sharing();
  const a = { name: 'Sonia', kit: 'A', weapon: 'X', fieldTimes: { kit: 4, weapon: 9 } };
  const b = { name: 'Sonia', kit: 'B', weapon: 'Y', portrait: 'poet.png', fieldTimes: { kit: 7, weapon: 2 } };
  for (const [one, two] of [[a, b], [b, a]]) {
    const p = box.sharedProfile(one, two);
    assert.equal(p.kit, 'B'); assert.equal(p.weapon, 'X'); assert.equal(p.portrait, 'poet.png');
  }
});
test('validate the whole immutable batch before applying its records', () => {
  const box = sharing();
  const lines = '{"format":"idletk-shared-hunts","version":2}\n' + JSON.stringify(['runs', {...run, archiveSentryOnly:true, sentryRoom:true}]) + '\n';
  assert.equal(box.parseShareBatch(lines)[0][1].actor, 'Kardov');
  assert.throws(() => box.parseShareBatch(lines + '["runs",{}]\n'), /Invalid shared hunt/);
});
test('retry after a successful upload with a lost acknowledgement verifies bytes before clearing the queue', async () => {
  const box = sharing();
  const records = [{ line: JSON.stringify(['runs', run]) + '\n' }];
  let stored, ack = 0;
  box.shareState = async () => false;
  box.shareAck = async () => { ack++ };
  box.huntApi = async (_token, path, options) => {
    if (options?.method === 'PUT') {
      stored = JSON.parse(options.body).content;
      throw Object.assign(Error('already there'), { status: 422 });
    }
    if (path.includes('/contents/')) return { sha: 'blob' };
    return { encoding: 'base64', content: stored };
  };
  await box.pushHuntBatch('test', records);
  assert.equal(ack, 1);
  box.downloadHuntBlob = async () => { throw Error('checksum mismatch') };
  await assert.rejects(box.pushHuntBatch('test', records), /checksum/);
  assert.equal(ack, 1);
});
test('a repository that becomes public stops syncing before any records leave the profile', async () => {
  const box = sharing();
  box.huntApi = async () => ({ private: false });
  await assert.rejects(box.checkHuntRepository('test'), /private/);
});
