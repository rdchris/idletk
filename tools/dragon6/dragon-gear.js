const dragonRanks = ['', 'Ench. ', 'Il san ', 'Ee san ', 'Sam san ', 'Sa san '];
const dragonPrefixes = ['', 'enchanted_', 'il_san_', 'ee_san_', 'sam_san_', 'sa_san_'];
const dragonItems = new Map(), dragonBestGear = {helm: [], hand: []};
for (const [family, name, slot, forgeable, tiers] of dragonGearCatalog) {
  let best;
  tiers.forEach((stats, rank) => {
    for (let forge = 0; forge <= (forgeable ? 3 : 0); forge++) {
      const values = stats.map(v => {
        let value = v;
        for (let i = 1; v > 0 && i <= forge; i++) value = Math.max(value + 1, Math.ceil(v * [1,1.15,1.3,1.5][i]));
        return value;
      });
      const [mana, vita, will, healing] = values;
      const id = dragonPrefixes[rank] + family + (forge ? '_' + 'p'.repeat(forge) : '');
      best = {id, family, slot, name: dragonRanks[rank] + name + '+'.repeat(forge), mana, vita, will, healing};
      dragonItems.set(id, best);
    }
  });
  dragonBestGear[slot].push(best);
}
function dragonEquipped(row) {
  let slots;
  try { slots = JSON.parse(row.heldControl)[3]; } catch { return null; }
  if (!Array.isArray(slots)) return null;
  const gear = {mana: 0, vita: 0, will: 0, helm: ''};
  for (const [slot, id] of slots) {
    if (!['3','4','5'].includes(String(slot))) continue;
    const item = dragonItems.get(id);
    if (!item) return null;
    for (const k of ['mana','vita','will']) gear[k] += item[k];
    if (String(slot) === '3') gear.helm = item.family;
  }
  return gear;
}
// Both hand slots accept the same catalog. Comparing unordered pairs also tests
// wearing two copies. A dominated pair cannot beat its replacement for any helm.
function dragonHandPairs() {
  const hands = dragonBestGear.hand, frontier = [];
  let count = 0;
  const dominates = (a, b) => a.mana >= b.mana && a.vita >= b.vita && a.will >= b.will;
  for (let i = 0; i < hands.length; i++) for (const b of hands.slice(i)) {
    const a = hands[i], pair = {hands: [a.name,b.name], mana: a.mana+b.mana, vita: a.vita+b.vita, will: a.will+b.will};
    count++;
    if (frontier.some(p => dominates(p, pair))) continue;
    for (let j = frontier.length-1; j >= 0; j--) if (dominates(pair, frontier[j])) frontier.splice(j, 1);
    frontier.push(pair);
  }
  return {count, frontier};
}
const dragonAssumptions = {will: 0, incoming: 1, incomingDamage: 25000, curse: 0, wake: .5, charmedDps: 25000, nonBoss: .9, poolFactor: 1.07,marked:.25,quest:.1};
function dragonHelmProc(family, options, room) {
  const def = weaponData[family];
  if (!def?.chance) return {dps: 0, healing: 0};
  const eligible = options.incoming;
  const rate = eligible > 0 ? 1 / (def.icdMs / 1000 + 1 / (eligible * def.chance)) : 0;
  const targets = Math.min(room.nearby, room.targets);
  let dps = 0, healing = 0;
  if (family === 'tiger_skull_helm' && rate > 0) {
    // The bank accumulates across the cooldown. The release spends it once per target.
    dps = eligible * options.incomingDamage * (.2 + .8 * options.curse) * targets;
  } else if (family === 'musical_charm') {
    dps = rate * targets * options.nonBoss * options.wake * .30 * room.wakeHit;
  } else if (family === 'chung_ryong_casque') {
    dps = rate * 18 * options.nonBoss * 3 * options.charmedDps;
  } else if (family === 'bear_helm') healing = rate * .12 * room.vita;
  return {dps, healing};
}
function dragonGearChoices(pairs, options, ref) {
  const all = [], byHelm = [];
  for (const helm of dragonBestGear.helm) {
    const measured = ref.procRates.get(helm.family);
    const proc = dragonHelmProc(helm.family, options, ref);
    if (measured?.weight > 0) proc.dps = measured.sum / measured.weight;
    byHelm.push({name: helm.name, effect: weaponData[helm.family]?.label, ...proc, measured: !!measured,
      mana: helm.mana, vita: helm.vita, will: helm.will});
    for (const p of pairs.frontier) {
      const mana = (p.mana + helm.mana - ref.gearMana) * options.poolFactor;
      const vita = p.vita + helm.vita - ref.gearVita;
      const effectiveWill = n => 1 + .005 * (1 + Math.min(255, Math.max(0,n)));
      const otherWill = ref.otherWill ?? options.will;
      const willRatio = effectiveWill(otherWill+p.will+helm.will)/effectiveWill(otherWill+ref.gearWill);
      const leaderDelta = ref.spellDps * ((1 + mana / ref.mana) * willRatio - 1) + proc.dps - ref.wornProc;
      all.push({helm: helm.name, hands: p.hands, mana, vita, leaderDelta, proc: proc.dps});
    }
  }
  return {all, byHelm};
}
