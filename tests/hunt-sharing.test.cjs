const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const dir = path.join(__dirname, '..', 'IdleTK-Browser-Meter');

function sharing(context = {}) {
  const listener = { addListener() {} };
  const box = vm.createContext({ crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, AbortSignal, AbortController,
    chrome: { runtime: { onInstalled: listener, onStartup: listener, onMessage: listener }, alarms: { onAlarm: listener } }, ...context });
  for (const file of ['database.js', 'shared-store.js', 'shared-github.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), box);
  }
  return box;
}
const run = { id: 's|Kardov', actor: 'Kardov', hunt: 'h', weapon: 'spectral_leaf', duration: 10000, damage: 65, date: 20, source: 'Capture' };
const soniaRun = { ...run, player: 'Sonia', archiveSentryOnly: true, sentryRoom: true };
const connection = { branch: 'main', token: 'github_pat_test' };
const repo = '/repos/rdchris/idletk-sonia-hunts';
const repoId = 1481061650;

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
    assert.deepEqual(Array.from(receipt.slice(0, 4)), ['github', repoId, 'main', 'received']);
    ack++;
  };
  box.huntApi = async (_connection, endpoint, options) => {
    if (options?.method === 'PUT') {
      path = endpoint;
      assert.ok(path.startsWith(repo + '/contents/sonia-hunt-batches/'));
      stored = JSON.parse(options.body).content;
      throw Object.assign(Error('already there'), { status: 422 });
    }
    if (endpoint === path + '?ref=main') return { sha: 'blob' };
    assert.equal(endpoint, repo + '/git/blobs/blob');
    return { encoding: 'base64', content: stored };
  };
  await box.pushHuntBatch(connection, records);
  assert.equal(ack, 1);
  box.decodeHuntBatch = async () => { throw Error('checksum mismatch') };
  await assert.rejects(box.pushHuntBatch(connection, records), /checksum/);
  assert.equal(ack, 1);
});
function archiveAccess(overrides = {}) {
  return {
    [repo]: { id: repoId, private: true, visibility: 'private', owner: { id: 1, type: 'User' }, default_branch: 'main' },
    '/user': { id: 1 },
    [repo + '/collaborators?per_page=2']: [{ id: 1 }],
    [repo + '/invitations?per_page=1']: [],
    [repo + '/keys?per_page=1']: [],
    ...overrides
  };
}

test('GitHub sync requires the exact private archive repository and its owner’s token', async () => {
  const box = sharing();
  const endpoints = archiveAccess();
  const fetch = async (_connection, endpoint) => {
    assert.ok(Object.hasOwn(endpoints, endpoint));
    return endpoints[endpoint];
  };
  box.huntApi = fetch;
  assert.equal(await box.checkHuntRepository(connection), 'main');
  const expected = endpoints[repo];
  for (const change of [{ private: false }, { id: 1473574753 }, { owner: { type: 'Organization' } }]) {
    endpoints[repo] = { ...expected, ...change };
    await assert.rejects(box.checkHuntRepository(connection), /requires the private/);
  }
  endpoints[repo] = expected;
  endpoints['/user'] = { id: 2 };
  await assert.rejects(box.checkHuntRepository(connection), /account that owns/);
});

test('sync with other access to the archive stops before reading or sending captures', async () => {
  const box = sharing({ navigator: { locks: { request: async (_name, _opts, callback) => callback({}) } } });
  box.backfillShareQueue = async () => assert.fail('should stop before reading the local archive');
  let status;
  box.chrome.storage = { local: {
    get: async () => ({ privateGitHubHuntToken: connection.token }),
    set: async update => { status = update.privateGitHubHuntStatus?.text; }
  } };
  for (const access of ['collaborators?per_page=2', 'invitations?per_page=1', 'keys?per_page=1']) {
    const endpoints = archiveAccess({ [repo + '/' + access]: [{ id: 2 }] });
    box.huntApi = async (_connection, endpoint) => {
      assert.ok(Object.hasOwn(endpoints, endpoint), 'unexpected network request: ' + endpoint);
      return endpoints[endpoint];
    };
    await box.syncPrivateHunts();
    assert.match(status, /no other collaborators, invitations, or deploy keys/);
  }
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
      assert.ok(endpoint.startsWith(repo + '/'));
      const api = endpoint.slice(repo.length);
      if (options?.method === 'PUT') {
        assert.ok(api.startsWith('/contents/' + directory + '/'));
        const request = JSON.parse(options.body);
        assert.equal(request.branch, 'main');
        files.set(api.slice('/contents/'.length), request.content);
        return;
      }
      if (api.startsWith('/git/blobs/')) return { encoding: 'base64', content: files.get(api.slice('/git/blobs/'.length)) };
      assert.ok(api.startsWith('/git/trees/'));
      const ref = decodeURIComponent(api.slice('/git/trees/'.length));
      if (ref === 'main') return { sha: 'root' + files.size, tree: [{ type: 'tree', path: directory, sha: directory }] };
      if (ref === directory) return { tree: Array.from(new Set([...files.keys()].map(file => file.split('/')[1])),
        group => ({ type: 'tree', path: group, sha: directory + '/' + group })) };
      return { tree: [...files.keys()].filter(file => file.startsWith(ref + '/'))
        .map(file => ({ type: 'blob', path: file.split('/').at(-1), sha: file })) };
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
