const pairPanel = $('recentPair'), pairA = $('recentPairA'), pairB = $('recentPairB');
let pairArchive, pairScope, pairCache, pairRequest = 0;
const pairNumberFormat = {format: n => meterNumber(n, 2)};
const pairNumber = value => Number.isFinite(value) ? pairNumberFormat.format(value) : '—';
const pairDelta = value => Number.isFinite(value) ? (value > 0 ? '+' : '')+pairNumber(value) : '—';

function updatePairChoices() {
  const scope = $('recentScope').value;
  if (pairArchive !== huntArchive || pairScope !== scope) {
    const choices = huntArchive.finished.filter(h => !h.excluded && (scope === 'all' ||
      (h.locations.length === 1 && h.locations[0].key === huntArchive.latest?.caveKey)));
    const ids = new Set(choices.map(h => h.id));
    const selectedB = ids.has(pairB.value) ? pairB.value : '';
    const first = [pairA.value,huntArchive.latest?.id,...choices.slice(0,2).map(h => h.id)]
      .find(id => ids.has(id) && id !== selectedB) || '';
    for (const select of [pairA,pairB]) {
      const options = choices.map(h => new Option(h.locations.map(c => c.name).join(' / ')+' · '+
        new Date(huntArchiveDate(h)).toLocaleString()+' · '+comparisonDuration(h.ms),h.id));
      select.replaceChildren(new Option('Choose a hunt',''),...options);
    }
    pairA.value = first;
    pairB.value = selectedB;
    pairArchive = huntArchive;
    pairScope = scope;
  }
  for (const [select,other] of [[pairA,pairB],[pairB,pairA]]) {
    for (const option of select.options) option.disabled = !!option.value && option.value === other.value;
  }
}

function pairTable(parent,title,headers,rows) {
  const section = lineupElement(parent,'details');
  lineupElement(section,'summary','',title);
  metricTable(lineupElement(section,'div','tablewrap'),headers,rows);
  return section;
}

function renderPairEvidence(a,b) {
  const root = $('pairEvidence'), status = $('pairVerdict');
  const metric = $('recentMetric').value, weighted = $('recentBasis').value === 'mana';
  const charms = $('recentIncludeCharms').checked, isXp = metric === 'xp' || metric === 'rate';
  const [ha,hb] = [a.hunt,b.hunt];
  const boards = huntBoardXp([ha,hb].map(huntBoardMeasurements),charms);
  const [sa,sb] = boards.map(h => huntScore(h,metric,weighted));
  const delta = recapDifference(sb,sa);
  const label = rankMetricNames[metric]+(weighted ? ' per 1M player max mana' : '')+
    (isXp ? (charms ? ' with charms' : ' without charms') : '');
  status.textContent = delta === null ? 'The archive has too little data to compare '+label+'.' :
    delta === 0 ? 'The hunts tied on '+label+' at '+pairNumber(sa)+'.' :
    'Hunt '+(delta>0?'B':'A')+' led by '+pairNumber(Math.abs(delta))+' '+label+'.';
  root.replaceChildren();
  lineupElement(root,'p','','Poet max mana · Hunt A '+formatPoetMana(ha.manaRange)+' · Hunt B '+formatPoetMana(hb.manaRange));
  const factors = [];
  function factor(title,x,y) {
    factors.push([title,pairNumber(x),pairNumber(y),pairDelta(recapDifference(y,x))]);
  }
  factor(label,sa,sb);
  const [xpA,xpB] = boards.map(h => h.xp);
  const killRateA = pairRate(a.kills,ha.ms,60000), killRateB = pairRate(b.kills,hb.ms,60000);
  const perKill = (xp,kills,hunt) => !hunt.xpCapped && Number.isFinite(xp) && kills > 0 ? xp/kills : null;
  const xpKillA = perKill(xpA,a.kills,ha), xpKillB = perKill(xpB,b.kills,hb);
  if (isXp && [killRateA,killRateB,xpKillA,xpKillB].every(Number.isFinite)) {
    lineupElement(root,'p','','Hunt A averaged '+pairNumber(killRateA)+' kills/min at '+pairNumber(xpKillA)+
      ' XP/kill. Hunt B averaged '+pairNumber(killRateB)+' kills/min at '+pairNumber(xpKillB)+' XP/kill.');
  }
  const [manaA,manaB]=[ha,hb].map(hunt=>metric==='dps'?hunt.sentryCap:isXp&&hunt.xpSample?hunt.xpSample.cap:hunt.cap);
  if (weighted && delta !== null) {
    lineupElement(root,'p','','Before mana normalization, A recorded '+pairNumber(boards[0][metric])+' '+
      rankMetricNames[metric]+' at '+pairNumber(manaA)+' average max mana. B recorded '+
      pairNumber(boards[1][metric])+' at '+pairNumber(manaB)+'.');
  }
  factor('Captured minutes',ha.ms/60000,hb.ms/60000);
  factor('Kills',a.kills,b.kills);
  factor('Kills/min',killRateA,killRateB);
  factor('Kill XP '+(charms?'with charms':'without charms'),xpA,xpB);
  factor('XP/kill',xpKillA,xpKillB);
  if (weighted) factor(metric==='dps'?'Sentry average max mana':isXp?'XP sample average max mana':'Hunt average max mana',manaA,manaB);
  factor('Whole-hunt damage',Number.isFinite(ha.standardDps)?ha.standardDps*ha.ms/1000:null,
    Number.isFinite(hb.standardDps)?hb.standardDps*hb.ms/1000:null);
  if (label !== 'Total DPS') factor('Total DPS',ha.standardDps,hb.standardDps);
  factor('Sentry minutes with damage coverage',ha.confirmedSentryMs/60000,hb.confirmedSentryMs/60000);
  factor('Sentry damage',ha.sentryDamage,hb.sentryDamage);
  if (label !== 'Sentry DPS') factor('Sentry DPS',ha.sentryDps,hb.sentryDps);

  const whole = metric === 'totalDps' || (isXp && [ha.standardDps,hb.standardDps].every(Number.isFinite));
  const memberRate = (e,name) => {
    const actor = e.members.get(name);
    return pairRate(actor ? actor[whole?'whole':'sentry'] : 0,whole?e.hunt.ms:e.hunt.confirmedSentryMs);
  };
  const members = [...new Set([...a.members.keys(),...b.members.keys()])].map(name => {
    const x=memberRate(a,name),y=memberRate(b,name);
    return {name,x,y,delta:recapDifference(y,x)};
  }).sort((x,y)=>compareValues(Number.isFinite(x.delta)?Math.abs(x.delta):null,
    Number.isFinite(y.delta)?Math.abs(y.delta):null,true)||x.name.localeCompare(y.name));
  const skills = pairSourceRows(a,b,'skills');
  const allRoomProcs = metric === 'dps' ? [] : pairSourceRows(a,b,'wholeProcs');
  const full = allRoomProcs.some(r => Number.isFinite(r.delta) || (Number.isFinite(r.a.count) && Number.isFinite(r.b.count)));
  const procs = full ? allRoomProcs : pairSourceRows(a,b,'procs');
  const procScope = full ? 'Whole-hunt' : 'Sentry';
  const scope = whole?'whole-hunt':'Sentry';
  const lead = members[0];
  if (lead?.delta) lineupElement(root,'p','',lead.name+' contributed '+pairNumber(Math.abs(lead.delta))+
    ' more '+scope+' DPS in Hunt '+(lead.delta>0?'B':'A')+', the largest recorded member difference.');
  for (const [rows,kind] of [[skills,'skill or effect'],[procs,'weapon proc']]) {
    const top = rows[0];
    if (!top?.delta) continue;
    const side = top.delta>0?'B':'A';
    let text = top.label+' dealt '+pairNumber(Math.abs(top.delta))+' more '+(kind==='weapon proc'?procScope:'Sentry')+' DPS in Hunt '+
      side+', the largest recorded '+kind+' difference.';
    if (kind==='weapon proc' && Number.isFinite(top.a.perMin) && Number.isFinite(top.b.perMin))
      text += ' It triggered '+pairNumber(top.a.perMin)+'/min in A and '+pairNumber(top.b.perMin)+'/min in B.';
    lineupElement(root,'p','',text);
  }
  pairTable(root,'Hunt totals and pace',['Measurement','Hunt A','Hunt B','B − A'],factors).open = true;
  pairTable(root,'Damage by party member',['Member',scope+' DPS A',scope+' DPS B','B − A'],
    members.map(m => [m.name,pairNumber(m.x),pairNumber(m.y),pairDelta(m.delta)]));
  for (const [rows,title,unit] of [[skills,'Sentry skills and effects','Hits'],[procs,procScope+' weapon procs','Activations']]) {
    if (!rows.length) {
      lineupElement(root,'p','pairNote',title+' · No named readings in this pair.');
      continue;
    }
    pairTable(root,title,['Recorded source','DPS A','DPS B','B − A',unit+' A',unit+' B',unit+'/min A',unit+'/min B'],
      rows.map(r => [r.label,pairNumber(r.a.dps),pairNumber(r.b.dps),pairDelta(r.delta),
        pairNumber(r.a.count),pairNumber(r.b.count),pairNumber(r.a.perMin),pairNumber(r.b.perMin)]));
  }
  lineupElement(root,'p','pairNote','Damage breakdowns use DPS before mana normalization. Proc damage also appears in the skill and member totals. A dash marks unavailable evidence.');
}

async function refreshRecentPair() {
  const request = ++pairRequest;
  if (!pairPanel.open || !huntArchive?.latest) return;
  updatePairChoices();
  const ids = [pairA.value,pairB.value], status = $('pairVerdict');
  if (!ids[0] || !ids[1] || ids[0] === ids[1]) {
    $('pairEvidence').replaceChildren();
    status.textContent = pairA.options.length < 3 ? 'Two completed hunts are needed in this cave scope.' :
      'Choose two different hunts to compare their performance.';
    return;
  }
  if (pairCache?.archive !== huntArchive || pairCache.a !== ids[0] || pairCache.b !== ids[1]) {
    pairCache = {archive:huntArchive,a:ids[0],b:ids[1],ready:Promise.all(ids.map(readPairHunt))};
    status.textContent = 'Reading both hunts…';
    $('pairEvidence').replaceChildren();
  }
  const cached = pairCache;
  try {
    const [a,b] = await cached.ready;
    if (request !== pairRequest) return;
    if (!a?.hunt.complete || !b?.hunt.complete) throw Error('Missing capture');
    renderPairEvidence(a,b);
  } catch {
    if (request !== pairRequest) return;
    pairCache = null;
    $('pairEvidence').replaceChildren();
    status.textContent = 'Could not read both captures. Reopen the comparison to retry.';
  }
}
pairPanel.ontoggle = pairA.onchange = pairB.onchange = refreshRecentPair;
