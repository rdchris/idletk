// The queue holds only record IDs and revision tokens. Capture data stays in its original store.
const shareStores = ['runs', 'profiles', 'sharedSnapshots'];
const shareProfileFields = ['role', 'portrait', 'kit', 'weapon'];

function shareTransaction(db, names, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let value;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error || Error('Hunt sharing transaction interrupted'));
    try { work(tx, result => { value = result }) }
    catch (error) { tx.abort(); reject(error) }
  });
}

async function backfillShareQueue() {
  const db = await archiveDB();
  await shareTransaction(db, [...shareStores, 'shareState', 'shareQueue'], 'readwrite', tx => {
    const state = tx.objectStore('shareState'), queue = tx.objectStore('shareQueue');
    const ready = state.get('backfilled');
    ready.onsuccess = () => {
      if (ready.result) return;
      for (const name of shareStores) {
        const q = tx.objectStore(name).openKeyCursor();
        q.onsuccess = () => {
          const cursor = q.result;
          if (!cursor) return;
          queue.put(crypto.randomUUID(), [name, cursor.primaryKey]);
          cursor.continue();
        };
      }
      state.put(true, 'backfilled');
    };
  });
}

async function sharePending(limit = 64) {
  const db = await archiveDB();
  return shareTransaction(db, [...shareStores, 'shareQueue'], 'readonly', (tx, result) => {
    const rows = [];
    let size = 0;
    result(rows);
    const q = tx.objectStore('shareQueue').openCursor();
    q.onsuccess = () => {
      const cursor = q.result;
      if (!cursor) return;
      const [name, id] = cursor.key, version = cursor.value;
      const request = tx.objectStore(name).get(id);
      request.onsuccess = () => {
        if (request.result === undefined) throw Error('Queued hunt record missing');
        const line = JSON.stringify([name, request.result]) + '\n';
        const bytes = new TextEncoder().encode(line).length;
        if (rows.length && bytes + size > 1024 * 1024) return;
        rows.push({ key: [name, id], version, line });
        size += bytes;
        if (size < 1024 * 1024 && rows.length < limit) cursor.continue();
      };
    };
  });
}

async function shareAck(rows, hash) {
  const db = await archiveDB();
  await shareTransaction(db, ['shareQueue', 'shareState'], 'readwrite', tx => {
    const queue = tx.objectStore('shareQueue');
    for (const { key, version } of rows) {
      const q = queue.get(key);
      q.onsuccess = () => { if (q.result === version) queue.delete(key) };
    }
    tx.objectStore('shareState').put(true, ['received', hash]);
  });
}

async function shareState(key, value) {
  const db = await archiveDB();
  return shareTransaction(db, 'shareState', value === undefined ? 'readonly' : 'readwrite', (tx, result) => {
    const store = tx.objectStore('shareState');
    if (value === undefined) { const q = store.get(key); q.onsuccess = () => result(q.result) }
    else store.put(value, key);
  });
}

async function saveSharedSnapshots(entries) {
  if (!entries.length) return;
  const db = await archiveDB();
  await shareTransaction(db, ['sharedSnapshots', 'shareQueue'], 'readwrite', tx => {
    const snapshots = tx.objectStore('sharedSnapshots');
    for (const item of entries) {
      if (!item?.id || !Array.isArray(item.rows)) continue;
      const q = snapshots.getKey(item.id);
      q.onsuccess = () => { if (q.result === undefined) queuedArchivePut(snapshots, item, item.id) };
    }
  });
}

function sharedProfile(old, row) {
  const merged = { ...old, name: row.name, fieldTimes: { ...old?.fieldTimes } };
  for (const field of shareProfileFields) {
    if (!row[field]) continue;
    const time = row.fieldTimes?.[field] || 0, prev = merged.fieldTimes[field] || 0;
    if (!merged[field] || time > prev || (time === prev && row[field] > merged[field])) {
      merged[field] = row[field];
      merged.fieldTimes[field] = time;
    }
  }
  return merged;
}

// Older checkpoints may still carry a completion or a Palace exclusion.
function sharedRun(old, row) {
  if (!old) return row;
  const elapsed = old.source === 'Capture' && row.source === 'Capture' ? row.duration - old.duration : 0;
  const order = elapsed || (row.date || 0) - (old.date || 0);
  const newer = order ? order > 0 : JSON.stringify(row) > JSON.stringify(old);
  const kept = newer ? row : old;
  return { ...kept, finished: old.finished || row.finished, huntComplete: old.huntComplete || row.huntComplete,
    palace: isPalaceRun(old) || isPalaceRun(row) || undefined };
}

const shareHeader = '{"format":"idletk-shared-hunts","version":1}\n';
function parseShareBatch(body) {
  const lines = body.trimEnd().split('\n');
  if (lines.shift() !== shareHeader.trimEnd()) throw Error('Unsupported shared archive format');
  return lines.map(line => {
    const [name, row] = JSON.parse(line);
    const named = value => typeof value === 'string' && value.length > 0;
    const number = value => Number.isFinite(value) && value >= 0;
    if (name === 'runs' && named(row?.id) && named(row.hunt) && named(row.actor) && named(row.weapon) &&
      number(row.duration) && number(row.damage)) return [name, row];
    if (name === 'profiles' && named(row?.name)) return [name, row];
    if (name === 'sharedSnapshots' && named(row?.id) && named(row.name) && Array.isArray(row.rows)) return [name, row];
    throw Error('Invalid shared hunt record');
  });
}

async function applyShareBatch(body, hash) {
  const entries = parseShareBatch(body), db = await archiveDB();
  await shareTransaction(db, [...shareStores, 'reviews', 'excludedHunts', 'shareState'], 'readwrite', tx => {
    const state = tx.objectStore('shareState'), receipt = state.get(['received', hash]);
    receipt.onsuccess = () => {
      if (receipt.result) return;
      for (const [name, row] of entries) {
        const store = tx.objectStore(name), q = store.get(name === 'profiles' ? row.name : row.id);
        q.onsuccess = () => {
          if (name === 'profiles') { store.put(sharedProfile(q.result, row)); return }
          if (name === 'sharedSnapshots') { if (!q.result) store.put(row); return }
          const run = sharedRun(q.result, row);
          store.put(run);
          if (isPalaceRun(run)) tx.objectStore('excludedHunts').put(true, run.hunt);
          tx.objectStore('reviews').delete(run.hunt);
        };
      }
      if (entries.some(([name, r]) => name === 'runs' && r.source === 'Capture')) {
        tx.objectStore('reviews').put({ id: 'restore-pending', version: crypto.randomUUID() });
      }
      state.put(true, ['received', hash]);
    };
  });
}
