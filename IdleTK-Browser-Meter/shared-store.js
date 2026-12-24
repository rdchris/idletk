// The queue holds only record IDs and revision tokens. Capture data stays in its original store.
const shareStores = ['runs', 'profiles'];
const shareProfileFields = ['role', 'portrait', 'kit', 'weapon', 'bagReading'];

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

async function backfillShareQueue(destination) {
  const db = await archiveDB();
  await shareTransaction(db, [...shareStores, 'shareState', 'shareQueue'], 'readwrite', tx => {
    const state = tx.objectStore('shareState'), queue = tx.objectStore('shareQueue');
    const key = ['github', 'destination'], ready = state.get(key);
    ready.onsuccess = () => {
      if (ready.result?.[0] === destination[0] && ready.result[1] === destination[1]) return;
      for (const name of shareStores) {
        const q = tx.objectStore(name).openKeyCursor();
        q.onsuccess = () => {
          const cursor = q.result;
          if (!cursor) return;
          if (name === 'runs' || isSoniaName(cursor.primaryKey)) queue.put(crypto.randomUUID(), [name, cursor.primaryKey]);
          cursor.continue();
        };
      }
      state.put(destination, key);
    };
  });
}

async function sharePending() {
  const db = await archiveDB();
  return shareTransaction(db, [...shareStores, 'shareQueue', 'huntEvidence'], 'readwrite', (tx, result) => {
    const batch = { rows: [], more: false }, owners = new Map();
    const byteLimit = 1024 * 1024, encoder = new TextEncoder();
    let size = 0, scanned = 0;
    result(batch);
    const q = tx.objectStore('shareQueue').openCursor();
    q.onsuccess = () => {
      const cursor = q.result;
      if (!cursor) return;
      const [name, id] = cursor.key, version = cursor.value;
      const next = () => {
        if (++scanned >= 256 || batch.rows.length >= 64 || size >= byteLimit) batch.more = true;
        else cursor.continue();
      };
      const skip = () => { cursor.delete(); next() };
      if (name === 'profiles' && !isSoniaName(id)) { skip(); return }
      const request = tx.objectStore(name).get(id);
      request.onsuccess = () => {
        const row = request.result;
        if (!row || (name === 'runs' && row.source !== 'Capture')) { skip(); return }
        const include = record => {
          const line = JSON.stringify([name, record]) + '\n';
          const bytes = encoder.encode(line).length;
          if (batch.rows.length && bytes + size > byteLimit) { batch.more = true; return }
          batch.rows.push({ key: [name, id], version, line });
          size += bytes;
          next();
        };
        if (name === 'profiles') { include(row); return }
        const includeHunt = sonia => {
          if (sonia) include({ ...archiveEvidenceRun(row), player: 'Sonia' });
          else skip();
        };
        if (owners.has(row.hunt)) { includeHunt(owners.get(row.hunt)); return }
        const evidence = tx.objectStore('huntEvidence').get(row.hunt);
        evidence.onsuccess = () => {
          const sonia = isSoniaHunt(evidence.result?.rows || []);
          owners.set(row.hunt, sonia);
          includeHunt(sonia);
        };
      };
    };
  });
}

async function shareAck(rows, receiptKey) {
  const db = await archiveDB();
  await shareTransaction(db, ['shareQueue', 'shareState'], 'readwrite', tx => {
    const queue = tx.objectStore('shareQueue');
    for (const { key, version } of rows) {
      const q = queue.get(key);
      q.onsuccess = () => { if (q.result === version) queue.delete(key) };
    }
    tx.objectStore('shareState').put(true, receiptKey);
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
  const kept = richerDamageCheckpoint(old,row) ?? (newer ? row : old);
  const other = kept === row ? old : row;
  const targetRules=kept.targetRules??other.targetRules,targetingNote=kept.targetingNote??other.targetingNote;
  const mobDebuffs=fullestDebuffCheckpoint(kept.mobDebuffs,other.mobDebuffs);
  const weaponBuffs=fullestDebuffCheckpoint(kept.weaponBuffs,other.weaponBuffs);
  const weaponRest=fullestWeaponRestCheckpoint(kept.weaponRest,other.weaponRest);
  const weaponStats=sameIntervalWeaponStats(kept,other);
  const palaceFloors=mergePalaceFloors(kept.palaceFloors,other.palaceFloors);
  return { ...kept, finished: old.finished || row.finished, huntComplete: old.huntComplete || row.huntComplete,
    ...(palaceFloors&&{palaceFloors}),
    ...(mobDebuffs&&{mobDebuffs}),
    ...(weaponBuffs&&{weaponBuffs}),
    ...(weaponRest&&{weaponRest}),
    ...(weaponStats&&{weaponStats}),
    ...(targetRules&&{targetRules}),...(targetingNote&&{targetingNote}),
    ...((cappedHuntXp(old)||cappedHuntXp(row))&&{xpCapped:true}),
    ...((kept.xpCap||other.xpCap)&&{xpCap:kept.xpCap??other.xpCap}),
    endXpBar: kept.endXpBar ?? old.endXpBar ?? row.endXpBar,
    palace: isPalaceRun(old) || isPalaceRun(row) || undefined };
}

const shareHeader = '{"format":"idletk-sonia-hunts","version":1}\n';
function parseShareBatch(body) {
  const lines = body.trimEnd().split('\n');
  const header = lines.shift();
  if (header !== shareHeader.trimEnd()) throw Error('Unsupported Sonia hunt batch format');
  return lines.map(line => {
    const [name, row] = JSON.parse(line);
    const named = value => typeof value === 'string' && value.length > 0;
    const number = value => Number.isFinite(value) && value >= 0;
    if (name === 'runs' && row?.source === 'Capture' && row.archiveSentryOnly === true && isSoniaName(row.player) &&
      named(row.id) && named(row.hunt) && named(row.actor) && named(row.weapon) &&
      number(row.duration) && number(row.damage)) return [name, row];
    if (name === 'profiles' && isSoniaName(row?.name)) return [name, row];
    throw Error('Invalid Sonia hunt record');
  });
}

async function applyShareBatch(body, receiptKey) {
  const entries = parseShareBatch(body), db = await archiveDB();
  const changes=await shareTransaction(db, [...shareStores, 'reviews', 'excludedHunts', 'shareState', ...compactArchiveStores], 'readwrite', (tx, result) => {
    const state = tx.objectStore('shareState'), receipt = state.get(receiptKey);
    const compact=trackCompactChanges(tx);
    result(compact.changes);
    receipt.onsuccess = () => {
      if (receipt.result) return;
      for (const [name, row] of entries) {
        const store = tx.objectStore(name), q = store.get(name === 'profiles' ? row.name : row.id);
        q.onsuccess = () => {
          if (name === 'profiles') { store.put(sharedProfile(q.result, row)); return }
          const captured = sentryArchiveRun(row);
          if (!captured) return;
          const run = sharedRun(q.result, captured);
          store.put(run);
          compact.mark(run);
          if (isPalaceRun(run)) tx.objectStore('excludedHunts').put(true, run.hunt);
          tx.objectStore('reviews').delete(run.hunt);
        };
      }
      if (entries.some(([name, r]) => name === 'runs' && r.source === 'Capture')) {
        tx.objectStore('reviews').put({ id: 'restore-pending', version: crypto.randomUUID() });
      }
      state.put(true, receiptKey);
    };
  });
  announceArchiveChange([...changes.keys()]);
}
