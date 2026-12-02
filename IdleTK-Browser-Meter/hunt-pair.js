// Actor damage adds across party members. XP, kills and elapsed time belong to the segment.
function pairSum(previous, value) {
  return Number.isFinite(previous) && Number.isFinite(value) ? previous + value : null;
}
function pairRate(amount, ms, unit = 1000) {
  return Number.isFinite(amount) && ms > 0 ? amount * unit / ms : null;
}
function addPairSource(sources, name, damage, count) {
  const prior = sources.get(name) || {damage:0, count:0};
  sources.set(name, {damage:pairSum(prior.damage, damage), count:pairSum(prior.count, count)});
}
function addPairProcs(ledger, procs) {
  if (!procs) { ledger.known = false; return; }
  for (const origin of ['natural','forced']) {
    const named = Object.entries(procs).filter(([key]) => key.startsWith(origin + '|'));
    const total = procs[origin];
    // Older captures only have the roll total. Compare the same roll across both hunts
    // when any contributing segment lacks its weapon split.
    const incomplete = total && ['casts','damage'].some(field => Number.isFinite(total[field]) &&
      named.reduce((sum,[,p]) => sum + p[field], 0) !== total[field]);
    if (total && (!named.length || incomplete)) {
      if (total.casts || total.damage || !Number.isFinite(total.damage)) ledger.unnamed.add(origin);
      addPairSource(ledger.entries, origin, total.damage, total.casts);
    } else {
      for (const [key,p] of named) addPairSource(ledger.entries, key, p.damage, p.casts);
    }
  }
}
function pairHuntEvidence(id) {
  const summary = newHuntSummary(id), members = new Map();
  const ledger = () => ({entries:new Map(), known:true, unnamed:new Set()});
  function member(name) {
    if (!members.has(name)) members.set(name, {whole:0, sentry:0, skills:ledger(), procs:ledger(), wholeProcs:ledger()});
    return members.get(name);
  }
  function add(row) {
    if (row.source !== 'Capture') return;
    addHuntRow(summary,row);
    const segment = summary.segments.get(row.segment || row.id.slice(0,-(row.actor.length+1)));
    (segment.pairActors ??= new Set()).add(row.actor);
    const actor = member(row.actor);
    const standard = row.standardDamage ?? (row.sentryRoom === true && !row.sentryDamageUnavailable ? row.damage : null);
    if (row.duration > 0 || Number.isFinite(standard)) actor.whole = pairSum(actor.whole,standard);
    if (row.duration > 0) addPairProcs(actor.wholeProcs,(row.stats || row.weaponStats)?.procs);
    if (!(recordedSentryMs(row) > 0) || row.sentryDamageUnavailable) return;
    actor.sentry = pairSum(actor.sentry,row.damage);
    const {skills,procs} = row.stats || {};
    if (!skills) actor.skills.known = false;
    else {
      let attributed = 0;
      for (const [name,s] of Object.entries(skills)) {
        addPairSource(actor.skills.entries,name,s.damage,s.hits);
        attributed += s.damage;
      }
      // Partial legacy breakdowns cannot establish that an absent skill did zero damage.
      if (!Number.isFinite(attributed) || !Number.isFinite(row.damage) || Math.abs(attributed - row.damage) > Math.max(1,row.damage)*1e-9) actor.skills.known = false;
    }
    addPairProcs(actor.procs,procs);
  }
  function finish() {
    let kills = 0;
    for (const segment of summary.segments.values()) {
      kills = pairSum(kills,segment.kills);
      if (!(segment.duration > 0)) continue;
      for (const name of segment.listed) {
        if (segment.pairActors.has(name)) continue;
        const actor = member(name);
        actor.whole = null;
        actor.wholeProcs.known = false;
        if (segment.sentryMs > 0) {
          actor.sentry = null;
          actor.skills.known = actor.procs.known = false;
        }
      }
    }
    return {hunt:summarizeHunt(summary), members, kills};
  }
  return {add,finish};
}

async function readPairHunt(id) {
  const evidence = pairHuntEvidence(id);
  await visitEvidenceIndex('hunt',IDBKeyRange.only(id),evidence.add);
  return evidence.finish();
}
function pairSourceRows(a,b,kind) {
  const result = [];
  for (const name of new Set([...a.members.keys(),...b.members.keys()])) {
    const ledgers = [a.members.get(name)?.[kind],b.members.get(name)?.[kind]];
    const unnamed = new Set(ledgers.flatMap(ledger => [...(ledger?.unnamed || [])]));
    const sources = ledgers.map(ledger => {
      const grouped = new Map();
      for (const [label,value] of ledger?.entries || []) {
        const origin = label.split('|')[0];
        addPairSource(grouped,unnamed.has(origin) ? origin : label,value.damage,value.count);
      }
      return grouped;
    });
    for (const key of new Set([...sources[0].keys(),...sources[1].keys()])) {
      const values = [a,b].map((evidence,i) => {
        const ms = kind === 'wholeProcs' ? evidence.hunt.ms : evidence.hunt.confirmedSentryMs;
        if (ledgers[i]?.known === false || !(ms > 0)) return {dps:null,count:null,perMin:null};
        const sample = sources[i].get(key) || {damage:0,count:0};
        return {dps:pairRate(sample.damage,ms),count:sample.count,perMin:pairRate(sample.count,ms,60000)};
      });
      const [origin,item] = key.split('|');
      const label = kind === 'skills' ? key : (item ? rankWeapon(item).label : 'All weapons') +
        ' · ' + (origin === 'forced' ? 'forced / overcharge' : 'natural roll');
      result.push({label:name+' · '+label, a:values[0], b:values[1], delta:recapDifference(values[1].dps,values[0].dps)});
    }
  }
  return result.sort((x,y) => compareValues(Number.isFinite(x.delta)?Math.abs(x.delta):null,
    Number.isFinite(y.delta)?Math.abs(y.delta):null,true) || x.label.localeCompare(y.label));
}
