const huntArchiveRecentLimit = 5;

function archiveCaveName(name) {
  return name.trim().replace(/([A-Za-z])(\d+)$/, '$1 $2');
}

function huntArchiveEntry(hunt, segments) {
  const locations = new Map();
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
  }
  if (!locations.size) addLocation(hunt.cave || 'Unknown cave', '');

  const {id, date, ended, cave, excluded, complete, ms, sentryPct, sentryDps, sentryDpsPerMana} = hunt;
  return {id, date, ended, cave, excluded, complete, ms, sentryPct, sentryDps, sentryDpsPerMana,
    roster: rankedHuntRoster(hunt), locations: [...locations.values()]};
}

function huntArchiveDate(hunt) {
  return hunt.ended || hunt.date || null;
}

function sortHuntArchive(hunts, metric = 'sentryDps', descending = true) {
  const value = metric === 'date' ? huntArchiveDate : hunt => Number.isFinite(hunt[metric]) ? hunt[metric] : null;
  return [...hunts].sort((a, b) =>
    compareValues(value(a), value(b), descending) ||
    compareValues(huntArchiveDate(a), huntArchiveDate(b), true) ||
    a.id.localeCompare(b.id));
}

function buildHuntArchive(entries) {
  const groups = new Map(), singleCaveHunts = new Map();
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
      singleCaveHunts.set(hunt.id, hunt);
      // Mixed captures remain accessible under each cave, but their DPS spans locations.
      if (hunt.excluded || cave.key === 'unknown cave' || !Number.isFinite(hunt.sentryDps)) continue;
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
  }

  const recent = sortHuntArchive(entries, 'date').slice(0, huntArchiveRecentLimit).map(hunt =>
    singleCaveHunts.get(hunt.id) ??
    {...hunt, caveKey: null, caveName: hunt.locations.map(cave => cave.name).join(' / '), caveRank: null, caveRankedCount: 0});
  const caves = [...groups.values()].sort((a, b) => ledgerCollator.compare(a.name, b.name) || a.key.localeCompare(b.key));
  return {recent, caves};
}
