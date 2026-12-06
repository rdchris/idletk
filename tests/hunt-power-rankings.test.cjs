const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const model = vm.createContext({
  $: () => ({addEventListener(){},replaceChildren(){},append(){}}),
  document: {createElement: () => ({append(){}})}
});
for (const name of ['cave-catalog','cave-labels','previous-hunt','database', 'evidence-pickers', 'tier-catalog', 'hunt-rank-roster', 'hunt-summary',
  'table-sort', 'hunt-companions', 'best-hunt-context', 'hunt-lineups', 'hunt-leaderboard', 'hunt-power-rankings']) {
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), model);
}
const minute = 60000, hour = 60 * minute, now = Date.UTC(2026, 11, 2, 18);

function visit(id, {ago, minutes, allies, playerDamage = 0, xp = 0, charms = 0, cap = 2e6,
  sentry = true, partySize = allies.length + 1, listed = allies.map(([name]) => name).join(' / '), effects = []}) {
  const duration = minutes * minute;
  const actors = [['Sonia','dark_staff',playerDamage,'Player'], ...allies, ...effects];
  return actors.map(([actor,weapon,standardDamage,role = 'Warrior']) => ({
    id:id + '|' + actor, segment:id, hunt:id, actor, weapon, role, player:'Sonia',
    lineup:listed, size:partySize, source:'Capture', sentryRoom:sentry, duration, date:now - ago,
    xp, charmXp:charms, standardDamage, damage:sentry ? standardDamage : 0,
    ...(cap && {mana:{capMean:cap,ms:duration}})
  }));
}

function build(visits) {
  return model.buildHuntPowerBoards(visits.flatMap(rows => model.collectHuntPowerSegments(rows, rows[0].hunt)));
}

test('best-hunt methods rank groups and recruits by one or up to five qualifying hunts', () => {
  const perHunt = (actor, xp, index) => {
    const id = actor + index;
    const rows = visit(id, {ago:(7-index)*hour,minutes:60,allies:[[actor,'war_axe',1000]],xp});
    return model.collectHuntPowerSegments(rows,id);
  };
  const segments = [
    ...[1000,20,30,40,50,1,null].map((xp,i) => perHunt('Ari',xp,i)),
    ...[350,350].map((xp,i) => perHunt('Bea',xp,i))
  ];
  const boards = model.huntPowerMetrics(segments.flat(),hour);
  const hunts = segments.map(sample => model.huntPowerMetrics(sample,Infinity));
  for (const scope of ['groups','recruits']) {
    const history = model.huntPowerHistory(hunts,scope,'rate',false,true);
    const ranking = method => Array.from(model.rankHuntPowerRows(boards,history,scope,'rate',false,true,method));
    assert.deepEqual(ranking('latest').map(row=>row.score),[350,null]);
    assert.deepEqual(ranking('best').map(row=>row.score),[1000,350]);
    const [bea,ari] = ranking('top-five');
    assert.equal(bea.score,350);
    assert.equal(bea.sample.length,2);
    assert.equal(ari.score,228);
    assert.deepEqual(Array.from(ari.sample,row=>row.hunt),['Ari0','Ari4','Ari3','Ari2','Ari1']);
  }
});

test('each lineup and weapon has its own rolling hunting hour, with shared XP counted once', () => {
  const first = visit('oldest', {ago:48*hour,minutes:40,allies:[['Ari','war_axe',1e6],['Eva','destiny_spear',1e6]],xp:1e6});
  const middle = visit('middle', {ago:8*hour,minutes:60,allies:[['Eva','destiny_spear',480000],['Ari','War Axe',360000]],
    playerDamage:600000,xp:800000,charms:200000,cap:2e6});
  const last = visit('latest', {ago:10*minute,minutes:30,allies:[['Ari','war_axe',540000],['Eva','destiny_spear',180000]],
    playerDamage:180000,xp:180000,charms:10000,cap:4e6,sentry:false,effects:[['Troops','',180000,'Ally']]});
  const changedWeapon = visit('swap', {ago:2*minute,minutes:4,allies:[['Ari','war_axe_p',24000],['Ivy','destiny_spear',0]],
    xp:180000,charms:0,cap:1e6});
  const oldGroup = visit('other', {ago:30*hour,minutes:3,allies:[['Bob','white_moon_axe',3000]],xp:10000});
  const {recruits, groups} = build([middle, last, first, changedWeapon, oldGroup]);
  const ari = recruits.find(row => row.label === 'Ari' && row.detail === 'War axe');
  assert.equal(ari.hunt, 'latest');
  assert.equal(ari.ms, hour);
  assert.equal(ari.totalDps, 200);
  assert.equal(ari.dps, 100);
  assert.equal(ari.sentryDpsPerMana, 50);
  assert.equal(ari.sentryMs, 30*minute);
  assert.equal(ari.cap, 3e6);
  assert.equal(ari.xp, 580000);
  assert.equal(ari.rankXp, 470000);
  assert.equal(ari.rate, ari.xp);
  assert.equal(recruits.find(row => row.detail === 'War axe+').ms, 4*minute);
  assert.equal(recruits.find(row => row.label === 'Ivy').totalDps, 0);
  assert.equal(recruits.some(row => ['Sonia','Troops'].includes(row.label)), false);
  const lineup = groups.find(row => row.label === 'Sonia, Ari, Eva');
  assert.equal(lineup.ms, hour);
  assert.equal(lineup.totalDps, 500);
  assert.equal(lineup.xp, ari.xp);
  assert.deepEqual(Array.from(lineup.members, member => [member.name,member.items[0]]), [
    ['Sonia','dark_staff'],['Ari','war_axe'],['Eva','destiny_spear']
  ]);
  assert.deepEqual(Array.from(ari.members, member => member.name), ['Ari']);
  assert.equal(groups.length, 3);
  assert.equal(model.isStaleHuntPower(groups.find(row => row.label === 'Sonia, Bob').ended, now), true);
  assert.equal(model.isStaleHuntPower(lineup.ended, now), false);
  assert.equal(model.isStaleHuntPower(now - 24*hour, now), false);
});

test('duration uses one clock per segment and hunt modes remain distinct', () => {
  const rows = visit('shared', {ago:0,minutes:15,allies:[['A','axe',1],['B','axe',1],['C','axe',1]]});
  const classify = (rows, mode) => model.leaderboardCapture(rows, {trial:{gear:{mode}}});
  assert.equal(classify(rows).eligible, false);
  for (const mode of ['Fellowship', 'Clan hunt']) {
    const timed = (sentry, other) => rows.flatMap(row => [
      {...row, segment:'sentry', duration:sentry, sentryRoom:true},
      {...row, segment:'hall', duration:other, sentryRoom:false}
    ]);
    assert.equal(classify(timed(0, 15*minute+1), mode).eligible, true);
    assert.equal(classify(timed(0, 5*minute).map(row=>({...row,endXpBar:{remaining:0}})), mode).eligible, true);
    assert.equal(classify(timed(10*minute, 5*minute-1), mode).eligible, false);
  }
  const longer = [...rows, {...rows[0], segment:'return', duration:1}];
  assert.equal(classify(longer).eligible, true);
  assert.equal(classify(longer).mode, 'four');
  assert.equal(classify(longer, 'Clan hunt').mode, 'clan');
  assert.equal(classify(rows.map(row => ({...row,size:9}))).mode, 'clan');
  assert.equal(classify([...rows, {...rows[0], segment:'return', size:9}]).mode, null);
  assert.equal(classify(rows.map(row => ({...row,size:undefined}))).mode, 'four');
});

test('missing legacy damage, lineup and mana do not invent a score or erase measured XP', () => {
  const rows = visit('legacy', {ago:hour,minutes:15,allies:[['Ari','war_axe',100000]],cap:null,
    sentry:false,xp:500000,charms:null,partySize:3,listed:'Ari / Bea'});
  for (const row of rows) delete row.standardDamage;
  rows.push({...rows[0], actor:'Snapshot', source:'Snapshot', xp:1e9});
  const {recruits, groups} = build([rows]);
  assert.equal(recruits.length, 1);
  assert.equal(recruits[0].totalDps, null);
  assert.equal(recruits[0].dps, null);
  assert.equal(recruits[0].sentryMs, 0);
  assert.equal(recruits[0].cap, null);
  assert.equal(groups[0].label, 'Sonia, Ari, Bea');
  assert.equal(groups[0].totalDps, null);
  assert.equal(groups[0].rankXp, null);
  assert.equal(groups[0].xp, 500000);
  assert.equal(groups[0].rate, 2000000);
  const unresolved = rows.map(row => ({...row, lineup:''}));
  assert.equal(build([unresolved]).groups.length, 0);
});

test('a lineup uses only XP, time and mana through the cap and fills the rolling hour with earlier hunting', () => {
  const allies = [['Ari','war_axe',180000]];
  const earlier = visit('earlier', {ago:2*hour, minutes:60, allies, xp:12000, charms:2000});
  const capped = visit('capped', {ago:30*minute, minutes:60, allies, xp:9600, charms:1000, cap:4e6});
  capped[1].xpCapped = true;
  capped[1].xpCap = {ms:15*minute,xp:3000,charmXp:600,mana:{ms:15*minute,capMean:3e6}};
  const after = visit('capped', {ago:0, minutes:30, allies, xp:5000, charms:0});
  for(const row of after){
    row.segment='after';
    row.offsetMs=hour;
  }
  for(const row of capped)row.offsetMs=0;
  const segments = [earlier,[...after,...capped]].flatMap(rows=>model.collectHuntPowerSegments(rows, rows[0].hunt));
  const xp = model.buildHuntPowerBoards(segments, true).groups[0];
  assert.equal(xp.ms,hour);
  assert.equal(xp.rate,12000);
  assert.equal(xp.rankRate,9900);
  assert.equal(xp.hunt,'capped');
  assert.equal(xp.ended,now-75*minute);
  assert.equal(xp.cap,2.25e6);
  const damage = model.buildHuntPowerBoards(segments).groups[0];
  assert.equal(damage.ended,now);
  assert.equal(damage.xp,9800);
});

test('legacy captures use their first full-bar checkpoint and omit captures already at the cap', () => {
  const store = field => [
    {offsetMs:2*hour,duration:hour,xp:80,charmXp:0,xpCapped:true},
    {offsetMs:hour,duration:hour,xp:field,charmXp:10,xpCapped:true},
    {offsetMs:0,duration:hour,xp:100,charmXp:20}
  ];
  assert.equal(model.huntRankingXp(store(40)).xp,140);
  assert.equal(model.huntRankingXp(store(0)).ms,hour);
  assert.equal(model.huntRankingXp([{duration:hour,xp:0,xpCapped:true}]).ms,0);
  assert.equal(model.huntRankingXp([{duration:hour,xp:80,xpCap:{ms:2000,startedFull:true}}]).ms,0);
});

test('companion rates follow the featured weapon and separate teammate weapon swaps', () => {
  const segments = [
    ['first','war_axe','spear',120000],
    ['swap','war_axe','war_axe',0],
    ['different','war_axe_p','spear',990000]
  ].flatMap(([id,weapon,teammateWeapon,damage]) => {
    const rows = visit(id,{ago:0,minutes:20,allies:[['Ari',weapon,1000],['Eva',teammateWeapon,damage]]});
    return model.collectHuntPowerSegments(rows,id);
  });
  const ari=model.buildHuntPowerBoards(segments).recruits.find(r=>r.actor==='Ari'&&r.detail==='War axe');
  const eva=[...ari.companions.values()].filter(r=>r.name==='Eva');
  assert.deepEqual(eva.map(r=>[r.weapon,r.sentrySum,r.time]).sort(),[
    ['spear',120000,20*minute],['war_axe',0,20*minute]
  ]);
});

test('individual hunts and grouped samples keep every lineup and cave distinct', () => {
  const segment = (id, cave, names, offset) => visit(id, {
    ago:0, minutes:20, allies:names.map(name => [name,'war_axe',100]), xp:1000
  }).map(row => ({...row, cave, offsetMs:offset, segment:id+offset}));
  const captures = [
    [...segment('a','Dragon 6',['Ari','Eva'],0), ...segment('a','Dragon 6',['Ari','Bea'],20*minute)],
    segment('b','dragon6',['Eva','Ari'],0), segment('c','Dragon 5',['Ari','Eva'],0)
  ].map(rows => model.collectHuntPowerSegments(rows,rows[0].hunt));
  const boards = model.huntPowerMetrics(captures.flat(),hour);
  boards.hunts = captures.map(rows => model.huntPowerMetrics(rows,Infinity));
  const history = model.huntPowerHistory(boards.hunts,'groups','rate',false,true);
  const ranked = method => model.rankHuntPowerRows(boards,history,'groups','rate',false,true,method);
  const instances = ranked('individual');
  assert.equal(instances.length,4);
  assert.equal(new Set(instances.map(row => row.key)).size,4);
  assert.equal(instances.filter(row => row.hunt === 'a').length,2);
  for (const method of ['latest','best','top-five']) assert.equal(ranked(method).length,3);
  assert.deepEqual(Array.from(history.values(), rows => rows.length).sort(),[1,1,2]);
});
