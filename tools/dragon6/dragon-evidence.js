// One session supplies one room mix. A segment's clock belongs to the room, even
// when the party changed equipment or a recruit has an incomplete damage ledger.
function dragonRoom(row) {
  return String(row.room || '').split('|')[0];
}
function dragonBuildId(role, kit, weapon) {
  return [role, ...kit, weapon].join('|');
}
function addDragonValue(map, key, value, weight) {
  if (!Number.isFinite(value) || !(weight > 0)) return;
  const stat = map.get(key) || {sum: 0, weight: 0};
  stat.sum += value * weight;
  stat.weight += weight;
  map.set(key, stat);
}
function dragonHistogram(row, weapon, channel, histogram) {
  // A single-target natural hit tells us nothing about the rest of the room.
  if (channel === 'Natural' && huntWeaponModels[weapon]?.[2] !== Infinity) return;
  const sample = row.stats?.activations?.[channel + '|' + weapon];
  const points = sample?.points?.filter(p => Number.isInteger(p[0]) && p[0] >= 0);
  if (!points?.length) return;
  const weight = (sample.linked || points.length) / points.length;
  for (const [n] of points) histogram.set(n, (histogram.get(n) || 0) + weight);
}
const dragonAreaMoves = {Inferno: .255, Hailstorm: .465, 'Volcanic Blast': .285,
  Whirlwind: .3375, Push: .525, Tornado: .435, 'Drain Room': .0975};
function collectDragonMember(room, row) {
  const role = String(row.role).toLowerCase();
  if (!Object.hasOwn(buildSlots, role) || row.lfg !== 6) return;
  const weapon = identifiedPartyWeapon(row.weapon) ? tierFamily(row.weapon) : null;
  if (weapon) {
    dragonHistogram(row, weapon, 'Natural', room.natural);
    dragonHistogram(row, weapon, 'Retribution', room.forced);
  }
  const kit = orderedHuntKit(role, row.kit);
  if (!kit) return;
  for (const move of kit) {
    const moveRow = row.stats?.skills?.[move];
    if (Object.hasOwn(dragonAreaMoves, move) && moveRow?.casts > 0 && Number.isFinite(moveRow.hits)) {
      addDragonValue(room.hits, move, moveRow.hits / moveRow.casts, moveRow.casts);
    }
  }
  const cap = stableMana(row), skills = row.stats?.skills;
  if (!weapon || !(cap > 0) || !skills || !Number.isFinite(row.damage) || row.damage < 0) return;
  const sum = Object.values(skills).reduce((n, s) => n + s.damage, 0);
  if (!Number.isFinite(sum) || Math.abs(sum - row.damage) > Math.max(1, row.damage) * 1e-9) return;
  const credit = weaponCredit(row, weapon);
  if (!credit) return;
  const weaponDamage = credit.direct + credit.support;
  if (weaponDamage > row.damage) return;
  const factor = 1000 / row.duration / cap;
  const add = (key, damage) => addDragonValue(room.rates, key, damage * factor, row.duration);
  add('w|' + weapon, weaponDamage);
  add('k|' + kit.join('|'), row.damage - weaponDamage);
  add('b|' + dragonBuildId(role, kit, weapon), row.damage);
  // Attribute otherwise unpriced damage only when the ledger identifies its source.
  for (const move of kit) {
    let extra = skills['Skill support · ' + move]?.damage || 0;
    if (['Frostbite','Set Trap','Venom Blade'].includes(move)) extra += skills[move]?.damage || 0;
    add('s|' + move, extra);
  }
}
function dragonSession(rows) {
  if (!rows.some(r => r.huntComplete) || rows.some(isPalaceRun)) return null;
  const segments = new Map();
  for (const r of rows) {
    if (!(r.duration > 0)) continue;
    const id = r.segment || r.id.slice(0, -(r.actor.length + 1));
    if (!segments.has(id)) segments.set(id, []);
    segments.get(id).push(r);
  }
  const rooms = new Map(), sizes = new Set(), lineups = new Map();
  let ms = 0;
  for (const group of segments.values()) {
    const first = group[0], key = dragonRoom(first);
    if (!key || !group.every(r => /^dragon\s*6$/i.test(exactRoomCave(r.room, r.cave) || '') &&
        dragonRoom(r) === key && r.size === first.size)) return null;
    sizes.add(first.size);
    const duration = Math.max(...group.map(r => r.duration));
    let room = rooms.get(key);
    if (!room) {
      room = {key, name: locationName(first.roomName) || roomLabel(first.room, first.cave),
        ms: 0, natural: new Map(), forced: new Map(), hits: new Map(), settings: new Map(), rates: new Map(), helmRates: new Map(), frames: [], kills: 0, damage: 0};
      rooms.set(key, room);
    }
    ms += duration;
    room.ms += duration;
    const leader = group.find(r => r.role === 'Player');
    if (leader) {
      if (Number.isFinite(leader.damage) && leader.damage >= 0) {
        addDragonValue(room.settings,'leaderDps',1000*leader.damage/leader.duration,leader.duration);
      }
      room.kills += leader.kills || 0;
      room.damage += group.reduce((n,r)=>n+(r.damage||0),0);
      const points=leader.stats?.targetFrames?.points;
      if(points?.length)for(const frame of points)room.frames.push({frame,weight:duration/points.length});
      const gear = dragonEquipped(leader);
      if (gear) {
        if(Number.isFinite(leader.stats?.rawWill))addDragonValue(room.settings,'otherWill',leader.stats.rawWill-gear.will,leader.duration);
        for (const [key, field] of [['mana','gearMana'],['vita','gearVita'],['will','gearWill']])
          addDragonValue(room.settings, field, gear[key], leader.duration);
        const skills = leader.stats?.skills || {};
        const direct = ['son_kal_poet','tornado_poet','wind_master_poet','healers_revenge_poet'];
        const damage = direct.reduce((n,k) => n + (skills[k]?.damage || 0), 0);
        if (Object.keys(skills).length) addDragonValue(room.settings,'spellDps',damage*1000/leader.duration,leader.duration);
        const credit = gear.helm && weaponCredit(leader, gear.helm);
        if (credit && (credit.direct + credit.support > 0 || !weaponData[gear.helm]?.chance)) {
          const rate = (credit.direct + credit.support)*1000/leader.duration;
          addDragonValue(room.helmRates,gear.helm,rate,leader.duration);
          addDragonValue(room.settings,'wornProc',rate,leader.duration);
        }
      }
      addDragonValue(room.settings, 'mana', stableMana(leader) || NaN, leader.duration);
      if (leader.maxVita > 0) addDragonValue(room.settings,'vita',leader.maxVita,leader.duration);
    }
    const part = partySegment(group);
    if (part && part.lfg === 6) {
      if(part.size===4){
        const builds=part.members.slice(1).map(r=>{const kit=orderedHuntKit(r.role,r.kit);return kit&&dragonBuildId(r.role,kit,tierFamily(r.weapon))});
        if(builds.every(Boolean))lineups.set(JSON.stringify(builds.slice().sort()),builds);
      }
      part.partyDamage = group.reduce((n, r) => n + r.damage, 0);
      const conditions = simLoadout({parts: [part], ms: part.ms}).conditions;
      for (const [field, value] of Object.entries(conditions)) {
        if (field !== 'mana' && field !== 'vita') addDragonValue(room.settings, field, value, duration);
      }
    }
    for (const r of group) collectDragonMember(room, r);
  }
  if (ms < 60000 || sizes.size !== 1) return null;
  return {id: rows[0].hunt, size: [...sizes][0], date: Math.max(...rows.map(r => r.date || 0)),
    started:Math.min(...rows.map(r=>r.started||Infinity)),ms, rooms,lineups};
}
async function readDragonStudy(progress) {
  const weapons = new Set([...tierCatalog.Weapon.map(([id]) => id), ...Object.keys(weaponData),
    ...Object.keys(heldItemPools), ...Object.keys(huntWeaponModels)].map(tierFamily));
  const sessions = [];
  let rows = [], visited = 0;
  function finish() {
    if (!rows.length) return;
    const session = dragonSession(rows);
    if (session) sessions.push(session);
    rows = [];
  }
  await visitEvidenceIndex('hunt', null, r => {
    if (r.source !== 'Capture') return;
    if (identifiedPartyWeapon(r.weapon)) weapons.add(tierFamily(r.weapon));
    if (rows.length && rows[0].hunt !== r.hunt) finish();
    rows.push(r);
    if (++visited % 1000 === 0) progress(visited);
  });
  finish();
  return {sessions, weapons: [...weapons].filter(w => w && !nonWeapons.has(w)).sort()};
}
