const loadoutWindow = 5;

// This reader runs inside the existing scene snapshot. Return only stable item and build fields.
function readTrialGear(scene, actors, roster, autocasts, rules) {
  const player = scene.player;
  if (!player.equipment || !Array.isArray(player.inventory) || !player.baseClass ||
      !player.baseStats || !Array.isArray(rules) || !scene._autocastState ||
      typeof player._bagBoonLegendaries !== 'function') return null;
  const item = piece => typeof piece === 'string' ? [piece, null] : [piece.identifier, piece.work ?? null];
  const equipped = Object.entries(player.equipment).filter(([, piece]) => piece).map(([slot, piece]) => [slot, ...item(piece)]);
  if (equipped.some(([, id]) => !id)) return null;

  // The game selects bag boons in locked-first order and can skip duplicate passives.
  // The first inventory prefix yielding each additional boon identifies its exact source item.
  const inventory = player.inventory.filter(Boolean);
  const ordered = [...inventory.filter(i => i.locked), ...inventory.filter(i => !i.locked)];
  const bag = [], count = player._bagBoonLegendaries().length;
  const view = Object.create(player);
  let from = 0;
  for (let slot = 1; slot <= count; slot++) {
    let low = from, high = ordered.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      view.inventory = ordered.slice(0, mid + 1);
      if (view._bagBoonLegendaries().length >= slot) high = mid;
      else low = mid + 1;
    }
    if (!ordered[low]?.identifier) return null;
    bag.push(item(ordered[low]));
    from = low + 1;
  }
  const recruits = [];
  for (let i = 1; i < actors.length; i++) {
    const a = actors[i], check = roster[i].weaponCheck, recruit = check?.trialRecruit;
    if (!a.name || !a.classId || !recruit || !Array.isArray(a._kit)) return null;
    const skills = a._kit.map(k => [k.id, k.rank ?? null, !!a._kitDisabled?.has(k.id)]);
    if (skills.some(([id]) => !id)) return null;
    recruits.push({name:a.name, role:a.classId, skills, weapon:check.item, gear:recruit.gear,
      clan:recruit.clan, training:player.clanMembers?.find(m => m.name === a.name)?.training ?? null});
  }
  recruits.sort((a,b) => a.name.localeCompare(b.name));
  if (!player.name || !Number.isFinite(player.baseStats.maxMana) || !Number.isFinite(player.baseStats.maxHp)) return null;
  const mode = recruits.some(r => r.clan) ? 'Clan hunt' : recruits.length ? 'Fellowship' : 'Solo';
  const party = recruits.map(r => [r.name, r.role, r.skills, r.training]);
  const build = [player.name, player.baseClass, player.level, player.ascensionCount, player.baseStats.maxMana,
    player.baseStats.maxHp, autocasts.map(([id,...settings]) => [id, ...settings,
      player.skillRanks?.get(id) ?? null, scene._autocastState.get(id)?.castRank ?? null]), rules, party];
  return {player:player.name, mode, build, equipped, bag, recruits:recruits.map(r => [r.name,r.weapon,r.gear]),
    mana:player.maxMana, vita:player.maxHp};
}

// Comparison allows different party members and builds. Each rolling window still uses the exact capture key.
function compositionScope(group) {
  return JSON.stringify([group.player, group.cave, group.gear.mode]);
}

function trialKey(value) {
  return JSON.stringify(value, (_, part) => {
    if (!part || typeof part !== 'object' || Array.isArray(part)) return part;
    return Object.fromEntries(Object.keys(part).sort().map(key => [key, part[key]]));
  });
}

let liveTrial = null;
function observeTrialFrame(frame, info, id, epoch, time, totals) {
  if (liveTrial?.id !== id) liveTrial = {id, player:frame.name, damage:0, effective:0, ms:0};
  const trial = liveTrial, gear = frame.trialGear;
  const cave = info?.title && exactRoomCave(frame.room, info.title);
  if (!gear || !cave || !(gear.mana > 0) || !(gear.vita > 0)) {
    trial.invalid = true; trial.current = null; return;
  }
  const conditions = trialKey([cave, gear.mode, gear.build]);
  const key = trialKey([conditions, gear.equipped, gear.bag, gear.recruits, gear.mana, gear.vita]);
  trial.current = {key, conditions, cave, gear};
  if (trial.key && trial.key !== key) trial.invalid = true;
  trial.key = key;
  if (trial.invalid) return;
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
  const result = {player:player || trial?.player, ended};
  if (complete && trial && !trial.invalid && trial.current) {
    Object.assign(result, trial.current, {ms:trial.ms, damage:trial.damage, effective:trial.effective});
  }
  return result;
}

// A return to the same setup and cave resumes its rolling window.
function rollingLoadouts(meta, effective = false, now = Date.now()) {
  const groups = new Map();
  const sorted = meta.filter(({trial, excluded}) => !excluded && trial?.key && trial.ended > 0 && trial.ended <= now)
    .sort((a,b) => b.trial.ended - a.trial.ended || b.id.localeCompare(a.id));
  for (const {id, trial} of sorted) {
    const {key, ended, ms} = trial;
    if (!groups.has(key)) groups.set(key, {...trial, samples:[], matches:0});
    const group = groups.get(key);
    group.matches++;
    if (group.samples.length < loadoutWindow) {
      const amount = effective ? trial.effective : trial.damage;
      group.samples.push({id, ended, rate:ms > 60000 && Number.isFinite(amount) ? amount * 60000 / ms : null});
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

async function readRollingLoadouts(effective) {
  let rows;
  await transact('huntRevisions','readonly',store => {
    const read = store.getAll();
    read.onsuccess = () => {rows = read.result};
  });
  return rollingLoadouts(rows,effective);
}

function loadoutSampleTone(group, now = Date.now()) {
  const count = group?.matches ?? 0;
  if (count < loadoutWindow) return 'low';
  if (count > loadoutWindow && now - group.samples.at(-1).ended <= 24 * 60 * 60 * 1000) return 'fresh';
  return 'aged';
}
