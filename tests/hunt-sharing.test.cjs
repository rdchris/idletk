const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const dir = path.join(__dirname, '..', 'IdleTK-Browser-Meter');

function sharing(context = {}) {
  const listener = { addListener() {} };
  const box = vm.createContext({ crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, AbortSignal, URLSearchParams,
    chrome: { runtime: { onInstalled: listener, onStartup: listener, onMessage: listener }, alarms: { onAlarm: listener } }, ...context });
  for (const file of ['database.js', 'shared-store.js', 'shared-gitlab.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), box);
  }
  return box;
}
const run = { id: 's|Kardov', actor: 'Kardov', hunt: 'h', weapon: 'spectral_leaf', duration: 10000, damage: 65, date: 20, source: 'Capture' };
const soniaRun = { ...run, player: 'Sonia', archiveSentryOnly: true, sentryRoom: true };
const connection = { projectId: '42', branch: 'main', token: 'test' };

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
  const lines = vm.runInContext('shareHeader', box) + JSON.stringify(['runs', soniaRun]) + '\n';
  assert.equal(box.parseShareBatch(lines)[0][1].actor, 'Kardov');
  assert.throws(() => box.parseShareBatch(lines + JSON.stringify(['runs', { ...soniaRun, player: 'Ari' }]) + '\n'), /Invalid Sonia hunt/);
  assert.throws(() => box.parseShareBatch(lines + '["profiles",{"name":"Ari"}]\n'), /Invalid Sonia hunt/);
});
test('legacy party rows can use a Sonia player reading from a different segment of the hunt', () => {
  const box = sharing();
  assert.equal(box.isSoniaHunt([run]), false);
  assert.equal(box.isSoniaHunt([run, { actor: 'SONIA', role: 'Player' }]), true);
  assert.equal(box.isSoniaHunt([run, { mana: { cap: 500 } }]), true);
  assert.equal(box.isSoniaHunt([soniaRun, { actor: 'Kardov', role: 'Player' }]), false);
  assert.equal(box.isSoniaHunt([{ actor: 'Sonia', role: 'Mage' }, { actor: 'Kardov', role: 'Player' }]), false);
});
test('retry after a successful upload with a lost acknowledgement verifies bytes before clearing the queue', async () => {
  const box = sharing();
  const records = [{ line: JSON.stringify(['runs', soniaRun]) + '\n' }];
  let stored, ack = 0, path;
  box.shareState = async () => false;
  box.shareAck = async (_rows, receipt) => {
    assert.deepEqual(Array.from(receipt.slice(0, 4)), ['gitlab', '42', 'main', 'received']);
    ack++;
  };
  box.huntApi = async (_connection, endpoint, options) => {
    if (options?.method === 'POST') {
      path = endpoint;
      assert.match(path, /\/repository\/files\/sonia-hunt-batches%2F/);
      stored = JSON.parse(options.body).content;
      throw Object.assign(Error('already there'), { status: 400 });
    }
    assert.equal(endpoint, path + '?ref=main');
    return { encoding: 'base64', content: stored };
  };
  await box.pushHuntBatch(connection, records);
  assert.equal(ack, 1);
  box.decodeHuntBatch = async () => { throw Error('checksum mismatch') };
  await assert.rejects(box.pushHuntBatch(connection, records), /checksum/);
  assert.equal(ack, 1);
});
test('GitLab project privacy checks reject group projects, group shares and other members', async () => {
  const box = sharing();
  const defaults = { id: 42, visibility: 'private', namespace: { kind: 'user' }, owner: { id: 1 },
    shared_with_groups: [], default_branch: 'main' };
  for (const change of [{ visibility: 'public' }, { namespace: { kind: 'group' } }, { shared_with_groups: [{ group_id: 2 }] }]) {
    box.huntApi = async (_connection, endpoint) => {
      assert.equal(endpoint, '');
      return { ...defaults, ...change };
    };
    await assert.rejects(box.checkHuntRepository(connection), /private GitLab project/);
  }
  box.huntApi = async (_connection, endpoint) => endpoint ? [{ id: 2 }] : defaults;
  await assert.rejects(box.checkHuntRepository(connection), /only the GitLab project owner/i);
  box.huntApi = async (_connection, endpoint) => endpoint ? [{ id: 1 }] : defaults;
  assert.equal(await box.checkHuntRepository(connection), 'main');
});
test('two devices append and receive each other’s batches without duplicates', async () => {
  const files = new Map(), directory = 'sonia-hunt-batches';
  const boxes = ['A', 'B'].map(() => sharing());
  for (const box of boxes) {
    const state = new Map();
    box.shareState = async (key, value) => value === undefined ? state.get(JSON.stringify(key)) : state.set(JSON.stringify(key), value);
    box.shareAck = async (_, key) => box.shareState(key, true);
    box.received = [];
    box.applyShareBatch = async (body, key) => {
      box.received.push(box.parseShareBatch(body)[0][1].id);
      await box.shareState(key, true);
    };
    box.huntApi = async (_connection, endpoint, options) => {
      const [api, query] = endpoint.split('?');
      if (options?.method === 'POST') {
        files.set(decodeURIComponent(api.split('/').at(-1)), JSON.parse(options.body).content);
        return;
      }
      if (api.startsWith('/repository/branches/')) return { commit: { id: String(files.size) } };
      if (api.startsWith('/repository/blobs/')) return { encoding: 'base64', content: files.get(api.slice('/repository/blobs/'.length)) };
      const params = new URLSearchParams(query), path = params.get('path');
      assert.equal(params.get('ref'), String(files.size));
      if (!path) return [{ type: 'tree', name: directory, path: directory, id: 'root' + files.size }];
      if (path === directory) return Array.from(new Set([...files.keys()].map(file => file.split('/')[1])),
        name => ({ type: 'tree', name, path: directory + '/' + name, id: name + files.size }));
      return [...files.keys()].filter(file => file.startsWith(path + '/'))
        .map(file => ({ type: 'blob', name: file.split('/').at(-1), id: file }));
    };
  }
  for (const [index, box] of boxes.entries()) {
    await box.pushHuntBatch(connection, [{ line: JSON.stringify(['runs', { ...soniaRun, id: 'device-' + index }]) + '\n' }]);
  }
  for (const [index, box] of boxes.entries()) {
    assert.equal((await box.pullHuntBatches(connection, 0)).more, true);
    assert.equal((await box.pullHuntBatches(connection, 12)).pulled, 1);
    assert.equal((await box.pullHuntBatches(connection, 12)).pulled, 0);
    assert.deepEqual(box.received, ['device-' + (1 - index)]);
  }
});
