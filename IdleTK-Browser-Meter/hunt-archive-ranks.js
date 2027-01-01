const huntArchiveRecentLimit = 5;

function archiveCaveName(name) {
  return name.trim().replace(/([A-Za-z])(\d+)$/, '$1 $2');
}

function huntArchiveContext(hunt, segments) {
  const locations = new Map(), sizes = new Set();
  let started = Infinity;
  function addLocation(name, room) {
    const label = archiveCaveName(name);
    const key = label.toLowerCase();
    if (!locations.has(key) || (!locations.get(key).room && room)) {
      locations.set(key, {key, name: label, room});
    }
  }

  // Group by the full cave label because difficulty tiers can share a physical room.
  for (const segment of segments.values()) {
    if (!(segment.duration > 0) && !segment.hasDamage) continue;
    addLocation(caveLabel(segment.room, segment.cave), segment.room);
    sizes.add(segment.size);
    const start = segment.started || (segment.date && segment.date - segment.duration);
    if (Number.isFinite(start)) started = Math.min(started, start);
  }
  if (!locations.size) addLocation(hunt.cave || 'Unknown cave', '');

  return {started: Number.isFinite(started) ? started : null, size: sizes.size === 1 ? [...sizes][0] : null,
    locations: [...locations.values()]};
}

function huntArchiveEntry(hunt, segments) {
  const {id, date, ended, cave, excluded, complete, ms, sentryMs, sentryPct, sentryDps, sentryDpsPerMana} = hunt;
  return {id, date, ended, cave, excluded, complete, ms, sentryMs, sentryPct, sentryDps, sentryDpsPerMana,
    ...huntArchiveContext(hunt, segments),
    manaRange:hunt.manaRange, mobDebuffs: hunt.mobDebuffs, targeting: hunt.targeting, standardDps: hunt.standardDps,totalDamage:hunt.totalDamage,
    clubEquipped:hunt.clubEquipped, ambers: hunt.ambers, amberTypes: hunt.amberTypes, lootDrops: hunt.lootDrops, rawGold: hunt.rawGold, gatheredGold: hunt.gatheredGold,
    xp: hunt.xp, rate: hunt.rate, rankXp: hunt.rankXp, rankRate: hunt.rankRate, cap: hunt.cap,
    effectiveSentryDamage:hunt.sentry?.effectiveDamage, sentryCap: hunt.sentryCap, sentryDamage: hunt.sentryDamage, confirmedSentryMs: hunt.confirmedSentryMs,
    roster: rankedHuntRoster(hunt).map(member=>{
      const amount=hunt.wholeByActor?.get(member.name);
      const wholeDamage=Number.isFinite(amount)&&!hunt.incompleteMembers?.has(member.name)?amount:null;
      return {...member,wholeDamage,wholeDps:wholeDamage!==null&&ms>0?wholeDamage*1000/ms:null};
    })};
}

function huntArchiveDate(hunt) {
  return hunt.ended || hunt.date || null;
}

function sortHuntArchive(hunts, metric = 'sentryDps', descending = true) {
  function value(hunt) {
    if (metric === 'date') return huntArchiveDate(hunt);
    if (metric === 'poetMaxMana') return hunt.manaRange?.[1] ?? null;
    return Number.isFinite(hunt[metric]) ? hunt[metric] : null;
  }
  return [...hunts].sort((a, b) =>
    compareValues(value(a), value(b), descending) ||
    compareValues(huntArchiveDate(a), huntArchiveDate(b), true) ||
    a.id.localeCompare(b.id));
}

// Walk each cave/party size once. A capture must finish before the next one starts.
// Missing measurements keep their chronological slots in the five-run comparison.
function attachArchiveHistory(cave) {
  const bySize = new Map();
  for (const run of cave.hunts) {
    if (run.excluded || run.locations.length !== 1 || !(run.size > 0) ||
        !Number.isFinite(run.started) || !exactRoomCave(run.locations[0].room,run.caveName)) continue;
    if (!bySize.has(run.size)) bySize.set(run.size, []);
    bySize.get(run.size).push(run);
  }
  for (const runs of bySize.values()) {
    const finished = runs.filter(run => run.complete && run.ended > run.started)
      .sort((a,b) => a.ended-b.ended || a.id.localeCompare(b.id));
    let end = 0;
    for (const run of runs.sort((a,b) => a.started-b.started)) {
      while (end < finished.length && finished[end].ended <= run.started) end++;
      run.previous = finished.slice(Math.max(0,end-huntArchiveRecentLimit),end);
    }
  }
}

function archiveTheoryResult(check, sentryMs) {
  if (!(sentryMs > 0)) return null;
  const groups = (check?.groups || []).filter(g => g.ms >= 60000 &&
    Number.isFinite(g.actual) && Number.isFinite(g.expected));
  if (!groups.length) return null;
  // Convert modeled and recorded components to damage over their own exposures,
  // then divide both subtotals by the same party Sentry clock.
  let actual = 0, expected = 0;
  for (const g of groups) {
    actual += g.actual * g.ms / sentryMs;
    expected += g.expected * g.ms / sentryMs;
  }
  const names = [...new Set(groups.map(g => g.actor))];
  return {actual, expected, names, bases: [...new Set(groups.map(g => g.basis))]};
}

function recentHuntWindow(finishes, focus) {
  const recent = finishes.slice(0, huntArchiveRecentLimit);
  const prior = [];
  if (focus && !focus.excluded) {
    for (const run of finishes) {
      const ended = huntArchiveDate(run);
      const earlier = Number.isFinite(focus.started) ? ended <= focus.started : ended < huntArchiveDate(focus);
      if (run.id === focus.id || run.excluded || !earlier) continue;
      prior.push(run);
      if (prior.length === 9) break;
    }
  }
  return {recent, prior};
}

function buildHuntArchive(entries, focusId) {
  const groups = new Map(), singleCave = new Map();
  for (const hunt of entries) {
    for (const location of hunt.locations) {
      let cave = groups.get(location.key);
      if (!cave) {
        cave = {...location, hunts: [], rankedCount: 0};
        groups.set(location.key, cave);
      } else if (!cave.room && location.room) {
        cave.room = location.room;
      }
      cave.hunts.push({...hunt, caveKey: cave.key, caveName: cave.name, caveRank: null});
    }
  }

  for (const cave of groups.values()) {
    let previousDps, rank = 0;
    cave.hunts = sortHuntArchive(cave.hunts);
    for (const hunt of cave.hunts) {
      if (hunt.locations.length !== 1) continue;
      if (hunt.complete && exactRoomCave(cave.room, cave.name)) singleCave.set(hunt.id,hunt);
      // Mixed captures remain accessible under each cave, but their DPS spans locations.
      if (!qualifiesLeaderboardDuration(hunt.ms) || hunt.excluded || cave.key === 'unknown cave' || !Number.isFinite(hunt.sentryDps)) continue;
      cave.rankedCount++;
      if (hunt.sentryDps !== previousDps) rank = cave.rankedCount;
      previousDps = hunt.sentryDps;
      hunt.caveRank = rank;
    }
    const performances=new Map();
    for(const hunt of cave.hunts){
      if(hunt.caveRank===null)continue;
      hunt.roster=hunt.roster.map(member=>({...member}));
      for(const member of hunt.roster){
        if(!Number.isFinite(member.dps))continue;
        if(!performances.has(member.name))performances.set(member.name,[]);
        performances.get(member.name).push(member);
      }
    }
    for(const scores of performances.values()){
      scores.sort((a,b)=>b.dps-a.dps);
      scores.forEach((member,i)=>{
        member.personalCaveRank=i&&member.dps===scores[i-1].dps?scores[i-1].personalCaveRank:i+1;
        member.personalCaveCount=scores.length;
      });
    }
    for (const hunt of cave.hunts) hunt.caveRankedCount = cave.rankedCount;
    attachArchiveHistory(cave);
  }

  const finished = sortHuntArchive(entries.filter(h => h.complete && huntArchiveDate(h)), 'date');
  const focusIndex = focusId ? finished.findIndex(h => h.id === focusId) : 0;
  const runs = finished.slice(Math.max(0, focusIndex)).map(hunt => singleCave.get(hunt.id) ||
    {...hunt, caveName: hunt.locations.map(c => c.name).join(' / ')});
  const latest = runs[0];
  const sameCave = latest?.caveKey ? runs.filter(h => h.caveKey === latest.caveKey) : [];
  const recentScopes = {cave: recentHuntWindow(sameCave, latest), all: recentHuntWindow(runs, latest)};
  const caves = [...groups.values()].sort((a, b) => ledgerCollator.compare(a.name, b.name) || a.key.localeCompare(b.key));
  const xpLeaders = sortHuntArchive(entries.filter(h =>
    h.complete && !h.excluded && qualifiesLeaderboardDuration(h.ms) && Number.isFinite(h.rate)), 'rate').slice(0, 5);
  return {recentScopes, caves, latest, xpLeaders, finished};
}
