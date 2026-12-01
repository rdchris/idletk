const gitLabApi = 'https://gitlab.com/api/v4';
const huntBatchDirectory = 'sonia-hunt-batches';
const shareAlarm = 'idletk-private-hunt-sync';
const continueShareAlarm = shareAlarm + '-continue';
let activeHuntSync;

async function huntApi(connection, path, options = {}) {
  const timeout = AbortSignal.timeout(25000);
  const response = await fetch(gitLabApi + '/projects/' + connection.projectId + path, {
    ...options, redirect: 'error', cache: 'no-store', credentials: 'omit',
    signal: connection.signal ? AbortSignal.any([timeout, connection.signal]) : timeout,
    headers: { 'PRIVATE-TOKEN': connection.token, Accept: 'application/json', 'Content-Type': 'application/json' }
  });
  if (!response.ok) {
    const details = { 401: 'check the token and its expiration', 403: 'check the token permissions',
      404: 'check the project ID and token access', 429: 'rate limit reached' };
    const error = Error('GitLab ' + response.status + (details[response.status] ? ' · ' + details[response.status] : ''));
    error.status = response.status;
    throw error;
  }
  return options.method === 'POST' ? undefined : response.json();
}

async function checkHuntRepository(connection) {
  const project = await huntApi(connection, '');
  if (String(project.id) !== connection.projectId || project.visibility !== 'private' ||
      project.namespace?.kind !== 'user' || !Number.isInteger(project.owner?.id) ||
      !Array.isArray(project.shared_with_groups) || project.shared_with_groups.length) {
    throw Error('Use a private GitLab project in your personal namespace, with no group access');
  }
  const members = await huntApi(connection, '/members/all?per_page=2');
  if (!Array.isArray(members) || members.some(member => member.id !== project.owner.id)) {
    throw Error('Only the GitLab project owner can have membership');
  }
  if (!project.default_branch || project.empty_repo) throw Error('Initialize the GitLab project with a README');
  return project.default_branch;
}

async function huntDigest(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}
function huntBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x4000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  return btoa(binary);
}
async function decodeHuntBatch(blob, hash) {
  if (blob.encoding !== 'base64') throw Error('Unknown hunt batch encoding');
  const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  if (await huntDigest(bytes) !== hash) throw Error('Hunt batch checksum mismatch');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
function gitLabShareKey(connection, ...parts) {
  return ['gitlab', connection.projectId, connection.branch, ...parts];
}

async function pushHuntBatch(connection, rows) {
  const bytes = new TextEncoder().encode(shareHeader + rows.map(r => r.line).join(''));
  const hash = await huntDigest(bytes);
  const file = huntBatchDirectory + '/' + hash.slice(0, 2) + '/' + hash + '.ndjson';
  const path = '/repository/files/' + encodeURIComponent(file);
  const receipt = gitLabShareKey(connection, 'received', hash);
  if (!await shareState(receipt)) {
    try {
      await huntApi(connection, path, { method: 'POST', body: JSON.stringify({
        branch: connection.branch, commit_message: 'Archive ' + rows.length + ' hunt records',
        encoding: 'base64', content: huntBase64(bytes)
      }) });
    } catch (error) {
      if (![400, 409, 422].includes(error.status)) throw error;
      // Another device or an interrupted response can leave the immutable file in place.
      let existing;
      try { existing = await huntApi(connection, path + '?ref=' + encodeURIComponent(connection.branch)) }
      catch (lookup) { if (lookup.status === 404) throw error; throw lookup }
      await decodeHuntBatch(existing, hash);
    }
  }
  await shareAck(rows, receipt);
}

async function* huntTree(connection, ref, path = '') {
  const perPage = 100;
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ ref, per_page: perPage, page });
    if (path) query.set('path', path);
    const entries = await huntApi(connection, '/repository/tree?' + query);
    yield* entries;
    if (entries.length < perPage) return;
  }
}

async function pullHuntBatches(connection, budget) {
  const branch = await huntApi(connection, '/repository/branches/' + encodeURIComponent(connection.branch));
  const ref = branch.commit.id, treeKey = gitLabShareKey(connection, 'tree');
  if (ref === await shareState(treeKey)) return { pulled: 0, more: false };
  let pulled = 0;
  for await (const directory of huntTree(connection, ref)) {
    if (directory.type !== 'tree' || directory.name !== huntBatchDirectory) continue;
    const directoryKey = gitLabShareKey(connection, 'directory', directory.name);
    if (directory.id === await shareState(directoryKey)) break;
    for await (const group of huntTree(connection, ref, directory.path)) {
      if (group.type !== 'tree' || !/^[a-f0-9]{2}$/.test(group.name)) continue;
      const groupKey = gitLabShareKey(connection, 'directory', group.path);
      if (group.id === await shareState(groupKey)) continue;
      for await (const file of huntTree(connection, ref, group.path)) {
        if (file.type !== 'blob' || !/^[a-f0-9]{64}\.ndjson$/.test(file.name)) continue;
        const hash = file.name.slice(0, 64), receipt = gitLabShareKey(connection, 'received', hash);
        if (await shareState(receipt)) continue;
        if (pulled >= budget) return { pulled, more: true };
        const blob = await huntApi(connection, '/repository/blobs/' + file.id);
        await applyShareBatch(await decodeHuntBatch(blob, hash), receipt);
        pulled++;
      }
      await shareState(groupKey, group.id);
    }
    await shareState(directoryKey, directory.id);
    break;
  }
  await shareState(treeKey, ref);
  return { pulled, more: false };
}

async function syncPrivateHunts() {
  return navigator.locks.request(shareAlarm, { ifAvailable: true }, async lock => {
    if (!lock) return;
    const { privateHuntSync: config } = await chrome.storage.local.get('privateHuntSync');
    if (!/^\d+$/.test(config?.projectId) || !config?.token) return;
    const controller = new AbortController();
    activeHuntSync = controller;
    const connection = { ...config, signal: controller.signal };
    try {
      connection.branch = await checkHuntRepository(connection);
      await backfillShareQueue([connection.projectId, connection.branch]);
      let sent = 0, more = false;
      for (let i = 0; i < 8; i++) {
        const batch = await sharePending();
        connection.signal.throwIfAborted();
        if (batch.rows.length) await pushHuntBatch(connection, batch.rows);
        sent += batch.rows.length;
        more = batch.more;
        if (!more) break;
      }
      const download = await pullHuntBatches(connection, 12);
      connection.signal.throwIfAborted();
      const text = 'Sent ' + sent + ' records and received ' + download.pulled + ' batches. ' +
        (more || download.more ? 'Catching up.' : 'Up to date.');
      await chrome.storage.local.set({ privateHuntStatus: { time: Date.now(), text } });
      if (more || download.more) await chrome.alarms.create(continueShareAlarm, { delayInMinutes: 1 });
    } catch (error) {
      if (!connection.signal.aborted) {
        await chrome.storage.local.set({ privateHuntStatus: { time: Date.now(), text: error.message + '. Sync will retry.' } });
      }
    } finally {
      activeHuntSync = undefined;
    }
  });
}

async function scheduleHuntSharing() {
  const { privateHuntSync } = await chrome.storage.local.get('privateHuntSync');
  if (privateHuntSync && !await chrome.alarms.get(shareAlarm)) await chrome.alarms.create(shareAlarm, { periodInMinutes: 5 });
}
if (chrome.alarms && chrome.storage) {
  chrome.runtime.onInstalled.addListener(async () => {
    await Promise.all([
      chrome.storage.local.remove(['huntShareToken', 'huntShareStatus']),
      chrome.alarms.clear('idletk-hunt-sharing'),
      chrome.alarms.clear('idletk-hunt-sharing-continue')
    ]);
    await scheduleHuntSharing();
  });
  chrome.runtime.onStartup.addListener(scheduleHuntSharing);
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === shareAlarm || alarm.name === continueShareAlarm) return syncPrivateHunts();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.privateHuntSync) activeHuntSync?.abort();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'sync-private-hunts' || sender.id !== chrome.runtime.id) return;
    scheduleHuntSharing().then(syncPrivateHunts).then(() => reply(true), () => reply(false));
    return true;
  });
}
