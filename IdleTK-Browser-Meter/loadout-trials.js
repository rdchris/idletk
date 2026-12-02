const loadoutWindow = 5;

// This reader is serialized into the game scene. Build details describe the sample.
function readTrialGear(scene, actors, roster, autocasts, rules, exactRelics) {
  const player = scene.player;
  if (!player.name || !player.equipment || !Array.isArray(exactRelics)) return null;
  const item = piece => typeof piece === 'string' ? [piece, null] : [piece.identifier, piece.work ?? null];
  const equipped = Object.entries(player.equipment).filter(([, piece]) => piece)
    .map(([slot, piece]) => [slot, ...item(piece)]);
  const held = equipped.find(([slot]) => slot === '0');
  if (held && !held[1]) {
    if (!roster[0].item) return null;
    held[1] = roster[0].item;
  }
  const recruits = [];
  for (let i = 1; i < actors.length; i++) {
    const a = actors[i], {item:weapon, weaponCheck} = roster[i], recruit = weaponCheck?.trialRecruit;
    if (!a.name || typeof weapon !== 'string' || !weapon) return null;
    const skills = (a._kit || []).filter(k => k.id).map(k => [k.id, k.rank ?? null, !!a._kitDisabled?.has(k.id)]);
    recruits.push({name:a.name, role:a.classId, skills, weapon, gear:recruit?.gear, clan:recruit?.clan,
      training:player.clanMembers?.find(m => m.name === a.name)?.training ?? null});
  }
  recruits.sort((a,b) => a.name.localeCompare(b.name));
  const mode = recruits.some(r => r.clan) ? 'Clan hunt' : recruits.length ? 'Fellowship' : 'Solo';
  const party = recruits.map(r => [r.name, r.role, r.skills, r.training]);
  const build = [player.name, player.baseClass, player.level, player.ascensionCount, player.baseStats?.maxMana,
    player.baseStats?.maxHp, autocasts.map(([id,...settings]) => [id, ...settings,
      player.skillRanks?.get?.(id) ?? null, scene._autocastState?.get?.(id)?.castRank ?? null]), rules, party];
  const bag = exactRelics.map(id => [id, null]);
  return {player:player.name, mode, build, equipped:equipped.filter(([,id]) => id), bag,
    recruits:recruits.map(r => [r.name,r.weapon,r.gear]), mana:player.maxMana, vita:player.maxHp};
}

function compositionScope(group) {
  return JSON.stringify([group.player, group.cave]);
}

function trialSetupKey(cave, gear) {
  if (!cave || !gear?.player || !Array.isArray(gear.equipped) || !Array.isArray(gear.recruits) ||
      !Array.isArray(gear.bag)) return null;
  const held = gear.equipped.find(([slot]) => String(slot) === '0');
  const recruits = gear.recruits.map(([name, weapon]) => [name,weapon]);
  const bag = gear.bag.map(([id]) => id);
  if ((held && !identifiedPartyWeapon(held[1])) || recruits.some(([name,weapon]) => !name || !identifiedPartyWeapon(weapon)) ||
      !bag.every(identifiedPartyWeapon)) return null;
  return JSON.stringify([gear.player, cave, held?.[1] ?? null, recruits.sort(), bag.sort()]);
}

let liveTrial = null;
function observeTrialFrame(frame, info, id, epoch, time, totals) {
  if (liveTrial?.id !== id) liveTrial = {id, player:frame.name, damage:0, effective:0, ms:0};
  const trial = liveTrial, gear = frame.trialGear;
  const cave = info?.title && exactRoomCave(frame.room, info.title);
  const key = trialSetupKey(cave, gear);
  if (!key) {
    trial.unverified = true; trial.current = null; trial.visit = null; return;
  }
  trial.current = {key, cave, gear};
  if (trial.key && trial.key !== key) trial.mixed = true;
  trial.key = key;
  if (trial.mixed || trial.unverified) return;
  if (info.sentry !== true) {trial.visit = null; return}
  const previous = trial.visit;
  if (!previous || previous.epoch !== epoch || previous.room !== frame.room || previous.stamp !== frame.stamp) {
    trial.visit = {epoch, room:frame.room, stamp:frame.stamp, remaining:frame.trialRemaining,
      at:time, first:totals, ms:0, damage:0, effective:0};
    return;
  }
  // An observed countdown difference is a lower bound when capture starts after room entry.
  if (time - previous.at <= 60000 || (frame.stamp && !(Number.isFinite(frame.trialRemaining) &&
      Number.isFinite(previous.remaining) && previous.remaining - frame.trialRemaining > 60))) return;
  const ms = totals.ms - previous.first.ms, damage = totals.damage - previous.first.damage;
  if (!(ms > 60000) || !(damage >= 0)) return;
  trial.ms += ms - previous.ms;
  trial.damage += damage - previous.damage;
  previous.ms = ms; previous.damage = damage;
  const effective = totals.effective - previous.first.effective;
  if (Number.isFinite(effective) && effective >= 0 && totals.effective != null && previous.first.effective != null) {
    if (trial.effective !== null) trial.effective += effective - previous.effective;
    previous.effective = effective;
  } else trial.effective = null;
}
function trialCheckpoint(id, player, complete, ended) {
  const trial = liveTrial?.id === id ? liveTrial : null;
  const result = {player:player || trial?.player, ended, setupVersion:1};
  if (complete && trial && !trial.mixed && !trial.unverified && trial.current) {
    Object.assign(result, trial.current, {ms:trial.ms, damage:trial.damage, effective:trial.effective});
  }
  return result;
}

// A return to the same setup and cave resumes its rolling window.
function rollingLoadouts(meta, effective = false, now = Date.now()) {
  const groups = new Map();
  const sorted = meta.filter(({trial, excluded}) => !excluded && trial?.gear && trial.ended > 0 && trial.ended <= now)
    .sort((a,b) => b.trial.ended - a.trial.ended || b.id.localeCompare(a.id));
  for (const {id, trial} of sorted) {
    const {ended, ms, gear} = trial;
    const key = trialSetupKey(trial.cave, gear);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, {...trial, key, player:gear.player, samples:[], matches:0});
    const group = groups.get(key);
    group.matches++;
    if (group.samples.length < loadoutWindow) {
      const amount = effective ? trial.effective : trial.damage;
      group.samples.push({id, ended, mana:gear.mana, rate:ms > 60000 && Number.isFinite(amount) ? amount * 60000 / ms : null});
    }
  }
  for (const group of groups.values()) {
    const rates = group.samples.map(s => s.rate).sort((a,b) => a-b);
    if (!rates.every(Number.isFinite)) continue;
    group.mean = rates.reduce((sum,n) => sum+n,0) / rates.length;
    const middle = Math.floor(rates.length/2);
    group.median = (rates[middle] + rates[Math.floor((rates.length-1)/2)]) / 2;
    group.low = rates[0]; group.high = rates.at(-1);
  }
  return groups;
}

// Earlier builds dropped otherwise usable hunts when unrelated build details changed.
function archivedSegmentSetup(row) {
  try {
    const [,,roster] = JSON.parse(row.control);
    const bag = JSON.parse(row.heldControl)[4], weaponRelics = JSON.parse(row.bagReading);
    if (!Array.isArray(weaponRelics) || !Array.isArray(bag) || !bag.every(identifiedPartyWeapon) ||
        !Array.isArray(roster) || roster.length !== row.size || new Set(roster.map(([name]) => name)).size !== roster.length) return null;
    if (bag.length < weaponRelics.length) return null;
    // Earlier captures could substitute proc families or omit non-weapon relics.
    // An edition or extra non-weapon relic identifies the full definition list.
    if (bag.length === weaponRelics.length && !bag.some(id => tierQuality(id).some(Boolean))) return null;
    const held = roster.find(([name]) => name === row.actor);
    if (!held || !identifiedPartyWeapon(held[1]) || held[1] !== row.weapon) return null;
    const recruits = roster.filter(member => member !== held).map(([name, weapon]) => [name, weapon]);
    const lineup = recruits.map(([name]) => name).sort().join(' / ');
    if (lineup !== row.lineup) return null;
    return {player:row.actor, equipped:[['0',held[1]]], bag:bag.map(id => [id]), recruits,
      mana:row.mana?.capMean ?? row.mana?.cap};
  } catch {
    return null;
  }
}

function recoverArchivedTrial(rows, ended) {
  if (!rows.some(row => row.source === 'Capture' && row.huntComplete)) return null;
  const segments = new Map();
  for (const row of rows) {
    if (row.source !== 'Capture' || !(row.duration > 0)) continue;
    if (!row.segment) return null;
    if (!segments.has(row.segment)) segments.set(row.segment, []);
    segments.get(row.segment).push(row);
  }
  let setup, ms = 0, damage = 0, effective = 0;
  for (const members of segments.values()) {
    const player = members.find(row => row.player ? row.player === row.actor : row.role === 'Player');
    if (!player) return null;
    const gear = archivedSegmentSetup(player), cave = exactRoomCave(player.room, player.cave);
    const key = trialSetupKey(cave, gear);
    if (!key || (setup && key !== setup.key)) return null;
    const weapons = new Map([[gear.player, gear.equipped[0][1]], ...gear.recruits]);
    if (members.length !== weapons.size || new Set(members.map(row => row.actor)).size !== weapons.size ||
        members.some(row => weapons.get(row.actor) !== row.weapon || row.duration !== player.duration)) return null;
    const offset = player.offsetMs ?? 0;
    if (!setup || offset >= setup.offset) setup = {key, cave, gear, player:gear.player, offset};
    if (player.sentryRoom !== true || player.duration <= 60000) continue;
    ms += player.duration;
    for (const row of members) {
      if (!Number.isFinite(row.damage)) damage = null;
      else if (damage !== null) damage += row.damage;
      const amount = effectiveValue(row);
      if (amount === null) effective = null;
      else if (effective !== null) effective += amount;
    }
  }
  return setup ? {...setup, ended, ms, damage, effective} : null;
}

const recoveredLoadouts = new Map();
async function readRollingLoadouts(effective) {
  let rows;
  await transact('huntRevisions','readonly',store => {
    const read = store.getAll();
    read.onsuccess = () => {rows = read.result};
  });
  const candidates = rows.filter(({trial, excluded}) => !excluded && trial?.ended > 0 && !trial.gear && !trial.setupVersion);
  const ids = candidates.filter(row => recoveredLoadouts.get(row.id)?.revision !== row.revision).map(row => row.id);
  if (ids.length) await visitCompactEvidenceHunts((evidence, meta) => {
    const trial = meta.trial?.ended > 0 && !meta.trial.gear && !meta.trial.setupVersion ?
      recoverArchivedTrial(evidence, meta.trial.ended) : null;
    recoveredLoadouts.set(meta.id, {revision:meta.revision, trial});
  }, {ids, effective:false});
  for (const row of candidates) {
    const recovered = recoveredLoadouts.get(row.id);
    if (recovered?.revision === row.revision && recovered.trial) row.trial = recovered.trial;
  }
  return rollingLoadouts(rows,effective);
}

function loadoutSampleTone(group, now = Date.now()) {
  const count = group?.matches ?? 0;
  if (count < loadoutWindow) return 'low';
  if (count > loadoutWindow && now - group.samples.at(-1).ended <= 24 * 60 * 60 * 1000) return 'fresh';
  return 'aged';
}
