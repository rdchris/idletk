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
