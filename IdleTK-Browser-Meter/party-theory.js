// The two theory views share a scenario. Recent recruits keep their observed
// weapons. The unrestricted comparison can use every quantified family.
function projectParty(pool, size, profiles, unavailable=[]) {
  const catalog = huntSimCatalog(huntSimDefaults, size);
  const byFamily = new Map(), byClass = new Map();
  for (const row of catalog) {
    const best = byFamily.get(row.weapon);
    if (!best || row.total > best.total) byFamily.set(row.weapon, row);
    const key = row.weapon + '/' + row.role;
    const prior = byClass.get(key);
    if (!prior || row.total > prior.total) byClass.set(key, row);
  }
  const grades = ['S', 'A', 'B', 'C', 'D'];
  const ranked = pool.recruits.map(person => {
    const {actor, weapon} = person;
    const role = recruitClass(person.role) || recruitClass(profiles.get(actor)?.role);
    const family = weapon ? tierFamily(weapon) : '';
    const verdict = roleVerdict({id: family}, size === 4 ? 'four' : 'raid', {});
    const build = byClass.get(family + '/' + role);
    const skills = modeledPartySkills(role, size);
    return {actor, weapon, family, role, skills, grade: verdict.grade || '', detail: verdict.reason,
      projected: build?.total ?? null, slot: 'Bench'};
  });
  const gradeRank = row => row.grade ? grades.indexOf(row.grade) : grades.length;
  ranked.sort((a, b) => gradeRank(a) - gradeRank(b) ||
    (b.projected ?? -1) - (a.projected ?? -1) || a.actor.localeCompare(b.actor));

  const capacity = size === 4 ? 3 : size - 2;
  const core = [], owners = new Map();
  let tester = null;
  for (const row of ranked) {
    if (unavailable.includes(row.actor)) {
      row.slot = 'Unavailable';
      row.reason = 'Marked unavailable on this device.';
    } else if (!row.weapon) row.reason = 'Equipped weapon unknown.';
    else if (!row.grade && row.projected === null) row.reason = 'No recruit weapon grade or damage projection available.';
    else if (owners.has(row.family)) row.reason = 'Shares a weapon family with ' + owners.get(row.family) + '.';
    else if (core.length < capacity || (size > 4 && !tester)) {
      owners.set(row.family, row.actor);
      if (core.length < capacity) {
        row.slot = 'Core';
        core.push(row);
      } else {
        row.slot = 'Test slot';
        tester = row;
      }
      row.reason = row.detail || 'Selected by projected direct damage.';
    } else row.reason = 'Higher-ranked recruits filled the available slots.';
  }
  const unrestricted = [...byFamily.values()].sort((a, b) => b.total - a.total ||
    a.weapon.localeCompare(b.weapon)).slice(0, size - 1);
  return {size, leader: pool.leader || {actor: 'Sonia', weapon: ''}, core, capacity, tester, ranked, unrestricted};
}
