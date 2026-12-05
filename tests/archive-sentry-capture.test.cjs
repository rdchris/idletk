const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
test('target priority changes survive compact evidence and stale local or shared checkpoints',()=>{
  const env=loadArchive(), readings=new Map();
  const base={id:'s|A',hunt:'h',source:'Capture',segment:'s',actor:'A',room:'ordinary',archiveSentryOnly:true,sentryRoom:false,duration:5000,offsetMs:0};
  const note={source:'player',rules:['boss']};
  for(const merge of [env.mergeRunCheckpoint,env.sharedRun]){
    const merged=merge({...base,targetingNote:note,targetRules:[]},{...base,duration:8000},true);
    assert.deepEqual(merged.targetRules,[]);
    assert.deepEqual(merged.targetingNote,note);
  }
  const rows=[{...base,targetRules:['boss']},{...base,segment:'next',offsetMs:5000,targetRules:['highest','boss']}];
  rows.toReversed().forEach(row=>env.addTargetReading(readings,env.compactEvidenceRow(row)));
  assert.equal(env.huntTargetingText(readings),'Targeting · Boss → Nearest  /  Highest Vita → Boss → Nearest');
});

test('finalizing or syncing the same segment preserves both damage totals in either display mode',()=>{
  const env=loadArchive();
  for(const sentryRoom of [true,false]){
    const measured=env.sentryArchiveRun({id:'s|A',hunt:'h',source:'Capture',segment:'s',actor:'A',
      date:1,duration:5000,archiveSentryOnly:true,sentryRoom,damage:120,standardDamage:120,
      effectiveDamage:75,effectiveStandardDamage:75});
    const final={...measured,date:2,huntComplete:true,effectiveDamage:sentryRoom?null:0,effectiveStandardDamage:null};
    for(const merge of [env.mergeRunCheckpoint,env.sharedRun]){
      for(const [a,b] of [[measured,final],[final,measured]]){
        const row=env.compactEvidenceRow(merge(a,b));
        assert.equal(row.huntComplete,true);
        assert.equal(env.displayRun(row,false).standardDamage,120);
        assert.equal(env.displayRun(row,true).standardDamage,75);
        assert.equal(env.displayRun(row,true).damage,sentryRoom?75:0);
      }
    }
  }
});

function loadArchive() {
  const roomNames = new Map();
  const sentryMaps = new Map([['ordinary', false], ['sentry', true]]);
  const live = {people: new Map([['Recruit', {portrait: 'data:image/png;base64,model'}]])};
  const env = vm.createContext({
    crypto, structuredClone, roomNames, sentryMaps, live, catalogSentryRoom: () => null,
    currentCaveTitle: () => 'Rat 3', setInterval() {}, $: () => ({})
  });
  for (const file of ['display-number.js', 'database.js', 'cave-catalog.js', 'cave-labels.js', 'hunt-insights.js', 'hunt-summary.js', 'performance.js', 'journal.js', 'shared-store.js','mob-debuffs.js','support.js']) {
    vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), env);
  }
  return env;
}

test('debuff uptime follows living targets, keeps simultaneous effects and counts overlap once across the party', () => {
  const env=loadArchive();
  const result=vm.runInContext(`
    const roomEpoch=1, reader=createMobDebuffReader(), tracker=buildSupportTracker(null,reader);
    const a={alive:true,currentHp:10}, b={alive:true,currentHp:30};
    const scene={time:{now:0},_mapId:'ordinary',monsters:[a,b]};
    const wielder={name:'Sonia'}, other={name:'Mage'};
    activeCave='Rat';context='ordinary|';busy=true;
    benchActor(wielder.name);benchActor(other.name);
    tracker.grant(a,wielder,tracker.cast(wielder,'Scourge',0),0,400,30,'sundered');
    a.sunderedUntil=400;
    tracker.grant(a,wielder,'winter_scepter',0,250,8);a.procRendUntil=250;
    tracker.grant(b,other,'winter_scepter',0,100,8);b.procRendUntil=100;
    function tick(now){scene.time.now=now;recordMobDebuffFrame(reader.read(scene),now)}
    tick(0);tick(100);
    tracker.grant(a,other,'winter_scepter',100,400,8);a.procRendUntil=500;
    tick(100);tick(300);
    a.currentHp=0;b.alive=false;tick(300);tick(600);
    const rows=segmentRecords(600), hunt=newHuntSummary('hunt');
    for(const r of rows.toReversed())addHuntRow(hunt,compactEvidenceRow(r));
    const saved=debuffCheckpoint();
    rotateSegment(600);
    context='sentry|ordinary'; benchActor(wielder.name);
    // No bridge from the preceding room, or across a missed reading.
    scene._mapId='sentry';scene._sentryRoomTick=true;scene._sentryReturnMapId='ordinary';
    tick(800);tick(1000);tick(5000);tick(5200);
    for(const r of segmentRecords(5200))addHuntRow(hunt,compactEvidenceRow(r));
    ({saved,carriers:rows.filter(r=>r.mobDebuffs).length,second:debuffCheckpoint(),summary:summarizeHunt(hunt).mobDebuffs})
  `,env);
  assert.equal(result.carriers,1);
  assert.equal(result.saved.observedMs,600);
  assert.equal(result.saved.anyMs,300);
  assert.deepEqual({...result.saved.effects},{Scourge:300,winter_scepter:300});
  assert.deepEqual(JSON.parse(JSON.stringify(result.second)),{observedMs:400,anyMs:0,effects:{}});
  assert.equal(result.summary.observedMs,1000);
  assert.equal(result.summary.anyMs,300);
});

test('debuff sampling clips native expiry, keeps unidentified sources generic and drops disconnected intervals', () => {
  const env=loadArchive();
  const result=vm.runInContext(`
    let roomEpoch=1;activeCave='Cave';context='ordinary|';
    const reader=createMobDebuffReader(),mob={alive:true,currentHp:1,procRendUntil:210,_sleepUntil:50};
    const scene={_mapId:'ordinary',time:{now:0},monsters:[mob]};
    reader.mark(mob,'_sleepUntil','midnight_sword',50);
    const start=reader.read(scene);
    recordMobDebuffFrame(start,0);scene.time.now=250;recordMobDebuffFrame(reader.read(scene),250);
    recordMobDebuffFrame(null,300);scene.time.now=400;recordMobDebuffFrame(reader.read(scene),400);
    roomEpoch++;scene.time.now=500;recordMobDebuffFrame(reader.read(scene),500);
    const empty=newHuntSummary('legacy');
    ({start,saved:debuffCheckpoint(),legacy:summarizeHunt(empty).mobDebuffs})
  `,env);
  assert.deepEqual({...result.start.ends},{'Weapon armor break':210,midnight_sword:50});
  assert.equal(result.saved.anyMs,210);
  assert.equal(result.saved.observedMs,250);
  assert.deepEqual({...result.saved.effects},{'Weapon armor break':210,midnight_sword:50});
  assert.equal(result.legacy,null);
});

test('live uptime carries across rooms, counts overlapping party and enemy effects once, and resets per hunt',()=>{
  const env=loadArchive();
  const result=vm.runInContext(`
    const roomEpoch=1,state={},reader=createMobDebuffReader();
    activeCave='Rat';context='ordinary|';busy=true;
    const player={alive:true,activeEffects:new Map([['inspire',{expiresAt:200}],['retributionPour',{startedAt:0,expiresAt:600,pour:5,hits:1}]])};
    const ally={_isRecruit:true,_alive:true,_berserkUntil:400,_pourSpent:1,_pourWindowAt:0,
      _recruitEffects:new Map([['inspire',{expiresAt:300}]])};
    const scene={_mapId:'ordinary',time:{now:0},monsters:[{alive:true,currentHp:1,blindedUntil:150,venomUntil:300}],
      player,_troopAllies:[ally]};
    function tick(now){scene.time.now=now;recordMobDebuffFrame(reader.read(scene),now)}
    tick(0);tick(500);
    rotateSegment(500);context='sentry|ordinary';scene._mapId='sentry';scene._sentryRoomTick=true;scene._sentryReturnMapId='ordinary';
    ally._alive=false;player.activeEffects.set('seaBreezeSanctuary',{label:'Sacred Verse',expiresAt:850});
    tick(600);tick(1000);tick(5000);tick(5100);
    // The enemy sampler still works while party timers are unavailable.
    delete scene.player;tick(5200);tick(5300);
    const first=structuredClone({buff:huntBuffUptime,debuff:huntDebuffUptime});
    newHuntIdentity();
    ({first,reset:[huntBuffUptime.observedMs,huntDebuffUptime.observedMs,previousDebuffFrame]})
  `,env);
  assert.deepEqual({...result.first.buff.effects},{Inspire:300,Berserk:400,swift_sword:250});
  assert.equal(result.first.buff.observedMs,1000);
  assert.equal(result.first.buff.anyMs,650);
  assert.deepEqual({...result.first.debuff.effects},{Blind:150,Venom:300});
  assert.equal(result.first.debuff.observedMs,1200);
  assert.equal(result.first.debuff.anyMs,300);
  assert.deepEqual(Array.from(result.reset),[0,0,null]);
});

test('local and shared checkpoint retries keep the fullest debuff reading once',()=>{
  const env=loadArchive();
  const data={observedMs:450,anyMs:175,effects:{Scourge:175}};
  const measured={source:'Capture',duration:500,mobDebuffs:data};
  for(const merge of [env.mergeRunCheckpoint,env.sharedRun]){
    for(const newer of [{source:'Capture',duration:550},{...measured,duration:510,mobDebuffs:{observedMs:200,anyMs:50,effects:{Scourge:50}}}]){
      for(const [a,b] of [[measured,newer],[newer,measured]]){
        const row=merge(a,b);
        assert.equal(row.duration,newer.duration);
        assert.deepEqual(row.mobDebuffs,data);
      }
    }
  }
});

test('weapon buff samples respect source labels, living recipients, spent charges, expiry and gaps',()=>{
  const env=loadArchive();
  const result=vm.runInContext(`
    const roomEpoch=1, reader=createMobDebuffReader();
    activeCave='Rat';context='ordinary|';busy=true;benchActor('Sonia');benchActor('Mage');
    const player={alive:true,activeEffects:new Map(),_procSlots:[],invisible:true,_invisLabel:'Invisible',_invisibleUntil:800};
    const mage={_isRecruit:true,_alive:true,_stealthUntil:800,_stealthIsVanish:false};
    const scene={_mapId:'ordinary',time:{now:0},monsters:[],player,_troopAllies:[mage]};
    function tick(t){scene.time.now=t;recordMobDebuffFrame(reader.read(scene),t)}
    player.activeEffects.set('seaBreezeSanctuary',{label:'Sea Breeze',expiresAt:800});
    tick(0);tick(100);
    mage._stealthUntil=250;mage._stealthIsVanish=true;
    player.activeEffects.set('spectralLeafPour',{startedAt:100,expiresAt:500,pour:10,hits:3});
    player.activeEffects.set('seaBreezeSanctuary',{label:'Sacred Verse',expiresAt:320});
    player.activeEffects.set('fangRampage',{expiresAt:400});player._enlightenedUntil=150;
    mage._recruitEffects=new Map([['robesSpite',{expiresAt:220}],['seaBreezeSanctuary',{label:"Bear's Hide",expiresAt:650}]]);
    tick(100);tick(200);
    mage._leafWindowAt=100;mage._leafSpent=3;
    player._procSlots=[{key:'spectral_leaf',leafCharges:1,leafUntil:270}];
    tick(200);tick(300);
    mage._alive=false;player.activeEffects.get('fangRampage').expiresAt=550;
    tick(300);tick(500);tick(4000);tick(4100);
    const rows=segmentRecords(4100), saved=rows.find(r=>r.weaponBuffs);
    const retained=[compactEvidenceRow(saved),sharedRun(saved,{...saved,weaponBuffs:undefined,duration:5000}),
      mergeRunCheckpoint({...saved,weaponBuffs:undefined,duration:5000},saved,true)];
    ({carriers:rows.filter(r=>r.weaponBuffs).length,data:saved.weaponBuffs,retained:retained.map(r=>r.weaponBuffs)})
  `,env);
  assert.equal(result.carriers,1);
  assert.equal(result.data.observedMs,600);
  assert.deepEqual({...result.data.effects},{do:150,swift_sword:220,bear_helm:200,ice_robes:120,
    baekhos_fang:400,spectral_leaf:170,wisdom_of_the_ages:50});
  for(const kept of result.retained)assert.deepEqual(kept,result.data);
});

test('archive retains whole-cave timing and XP and standard DPS while rating only Sentry Room damage', () => {
  const env = loadArchive();
  const result = vm.runInContext(`
    const report = huntMeasurements('hunt');
    context='ordinary'; segmentXp=800;
    const actor=benchActor('Recruit');
    actor.damage=9000; actor.supportDamage=200; actor.hits=4;
    actor.stats.skills.Swing={damage:9000,hits:4};
    actor.other={enemy:{damage:100}};
    const outside=segmentRecords(8000)[0];
    report.add(outside);
    const liveDamage=actor.damage;
    const liveSkillDamage=actor.stats.skills.Swing.damage;

    context='sentry|ordinary'; segmentId='second'; began=8000; segmentXp=200;
    actor.damage=1000; actor.supportDamage=200; actor.hits=4;
    actor.stats.skills.Swing.damage=1000;
    const inside=segmentRecords(10000)[0];
    report.add(inside);
    const hunt=newHuntSummary('hunt');
    addHuntRow(hunt,compactEvidenceRow(outside)); addHuntRow(hunt,compactEvidenceRow(inside));
    ({outside,inside,liveDamage,liveSkillDamage,report:report.finish().report,summary:summarizeHunt(hunt)})
  `, env);
  assert.equal(result.outside.duration, 8000);
  assert.equal(result.outside.cave, 'Rat 3');
  assert.equal(result.outside.damage, 0);
  assert.equal(result.outside.supportDamage, 0);
  assert.equal(result.outside.hits, 0);
  assert.equal(result.outside.stats, undefined);
  assert.equal(result.outside.other, undefined);
  assert.equal(result.liveDamage, 9000);
  assert.equal(result.liveSkillDamage, 9000);
  assert.equal(result.inside.portrait, 'data:image/png;base64,model');
  assert.equal(result.inside.stats.skills.Swing.damage, 1000);
  assert.equal(result.report.duration, 10000);
  assert.equal(result.report.xp, 1000);
  assert.equal(result.report.total, 1000);
  assert.equal(result.report.damageMs, 2000);
  assert.equal(result.report.sentryMs, 2000);
  assert.equal(result.outside.standardDamage, 9000);
  assert.equal(result.summary.standardDps, 1000);
  assert.equal(result.summary.dps, 500);
  assert.equal(result.summary.sentryDps, 500);
  assert.equal(result.summary.cave, 'Rat 3');
});

test('legacy shared batches and unverified rooms cannot put full-hunt damage back into the archive', () => {
  const env = loadArchive();
  const legacy = '{"format":"idletk-shared-hunts","version":1}\n["profiles",{"name":"Old"}]\n';
  assert.throws(() => env.parseShareBatch(legacy), /Unsupported Sonia hunt batch format/);
  assert.equal(env.sentryArchiveRun({source:'Capture', damage:100, sentryRoom:true}), null);
  const row = env.sentryArchiveRun({archiveSentryOnly:true, source:'Capture', duration:3000, room:'unknown',
    damage:700, rawDamage:750, contributed:30, stats:{}, other:[]});
  assert.equal(row.duration, 3000);
  assert.equal(row.damage, 0);
  assert.equal(row.rawDamage, 0);
  assert.equal(row.contributed, undefined);
  assert.equal(row.stats, undefined);
  assert.equal(env.archiveDamageMs(row), 0);
});

test('the completed hunt retains its own closing XP bar through checkpoints, sharing and compact history', () => {
  const env = loadArchive();
  const closing = vm.runInContext(`
    context='sentry|ordinary'; busy=true;
    benchActor('Recruit'); benchActor('Sonia');
    live.xpBar={size:120000,remaining:0};
    rotateSegment(60000,true,true);
    live.xpBar={size:300000,remaining:250000};
    [...pendingSegments.values()][0]
  `, env);
  assert.equal(closing.filter(r => r.endXpBar).length, 1);
  const final = closing.find(r => r.huntComplete);
  const checkpoint = {...final, duration:65000, huntComplete:false, endXpBar:undefined};
  for (const merge of [env.mergeRunCheckpoint,env.sharedRun]) {
    for (const [a,b] of [[checkpoint,final],[final,checkpoint]]) {
      const hunt = env.newHuntSummary('test');
      env.addHuntRow(hunt, env.compactEvidenceRow(merge(a,b)));
      const summary = env.summarizeHunt(hunt);
      assert.equal(summary.ms, 65000);
      assert.equal(summary.xp, null);
      assert.equal(summary.rankRate, null);
      assert.deepEqual({...summary.endXpBar}, {size:120000,remaining:0});
    }
  }
  const older = env.newHuntSummary('older');
  env.addHuntRow(older, env.compactEvidenceRow({...final, endXpBar:undefined}));
  assert.equal(env.summarizeHunt(older).endXpBar, undefined);
});

test('live charm totals survive room changes, remember unknown bonuses and reset for the next hunt', () => {
  const env=loadArchive();
  vm.runInContext(`
    const caveMaps=new Map([['ordinary','Rat'],['sentry','Rat']]),state={};
    let updated=false,now=0;
    function elapsed(){return now}
    function kill(room,xp,bonus){now+=1000;recordKillXp(xp,'Sonia',1,1,room,'Recruit',0,bonus)}
    function totals(){return [huntXp,huntCharmXp,segmentCharmXp]}
    busy=true;
    kill('ordinary|',300,100);
    kill('sentry|ordinary',200,0);
  `,env);
  const read=()=>Array.from(vm.runInContext('totals()',env));
  assert.deepEqual(read(),[500,100,0]);
  vm.runInContext("kill('sentry|ordinary',50,null);kill('ordinary|',100,10)",env);
  assert.deepEqual(read(),[650,null,10]);
  vm.runInContext("rotateSegment(now);newHuntIdentity();kill('ordinary|',100,0)",env);
  assert.deepEqual(read(),[100,0,0]);
});

test('loot totals survive room changes and checkpoints without multiplying by party size', () => {
  const env=loadArchive();
  const result=vm.runInContext(`
    const caveMaps=new Map([['ordinary','Rat'],['sentry','Rat']]),state={};
    let updated=false,now=0;
    function elapsed(){return now}
    tracksGatheredGold=tracksRawGold=true;newHuntIdentity();busy=true;
    activeCave='Rat';context='ordinary|';benchActor('Sonia');benchActor('Recruit');
    recordKillEvent('amber-drops',context,3,'dark_amber');
    recordKillEvent('raw-gold',context,14000);
    recordItemDrops(context,[{id:'fried_egg',name:'Fried egg',amount:3,group:'food'}]);
    const early=segmentRecords(1000);
    recordKillEvent('loot-gold',context,650,'Sonia','Rat');
    recordKillEvent('amber-drops',context,2,'white_amber');now=2000;rotateSegment(now);
    const first=[...pendingSegments.values()][0];
    recordKillEvent('loot-gold','sentry|ordinary',350,'Sonia','Rat');
    benchActor('Recruit');recordKillEvent('amber-drops',context,4,'dark_amber');
    recordItemDrops(context,[{id:'fried_egg',name:'Fried egg',amount:2,group:'food'},{id:'iron_ore',name:'Iron ore',amount:4,group:'items'}]);now=3000;
    const last=segmentRecords(now);
    const h=newHuntSummary('hunt'), reportSegments=new Map();
    for(const r of [...first,...early,...last]){
      const compact=compactEvidenceRow(r);
      addHuntRow(h,compact);
      addReportSegment(reportSegments,r.segment,r);
    }
    const archive=huntLootTotals(h.segments.values()), detail=huntLootTotals(reportSegments.values());
    const liveTotals=[huntAmbers,huntRawGold,huntGatheredGold], liveTypes={...huntAmberTypes};
    const rooms=roomYields(reportSegments.values()).map(r=>[r.key,amberBreakdown(r)]);
    activeCave='';caveMaps.set('outside','');recordKillEvent('raw-gold','outside|',30);
    recordKillEvent('loot-gold','outside|',800,'Sonia','');
    const afterExit=huntGatheredGold;
    rotateSegment(now);newHuntIdentity();
    ({archive,detail,rooms,liveTotals,liveTypes,afterExit,reset:[huntAmbers,huntRawGold,huntGatheredGold,live.lootDrops.size],resetTypes:huntAmberTypes,lastGold:last[0].rawGold})
  `,env);
  for(const view of [result.archive,result.detail]){
    const {lootDrops,...totals}=view;
    assert.deepEqual({...totals,amberTypes:{...totals.amberTypes}},{ambers:9,amberTypes:{dark_amber:7,white_amber:2},rawGold:14000,gatheredGold:15000});
    assert.deepEqual(Array.from(lootDrops,drop=>[drop.name,drop.group,drop.amount]),[['Fried egg','food',5],['Iron ore','items',4]]);
    assert.equal(env.amberBreakdown(view),'Dark × 7 · White × 2');
  }
  assert.deepEqual(Object.fromEntries(result.rooms),{'ordinary|':'Dark × 3 · White × 2','sentry|ordinary':'Dark × 4'});
  assert.deepEqual({...result.liveTypes},{dark_amber:7,white_amber:2});
  assert.deepEqual({...result.resetTypes},{});
  assert.deepEqual([...result.liveTotals],[9,14000,15000]);
  assert.deepEqual([...result.reset],[0,0,0,0]);
  assert.equal(result.afterExit,15000);
  assert.equal(result.lastGold,0);
  const legacy=env.huntLootTotals([{ambers:35},{ambers:328},{ambers:15}]);
  assert.equal(legacy.ambers,378);assert.equal(legacy.rawGold,null);assert.equal(legacy.lootDrops,null);
  assert.equal(env.amberBreakdown(legacy),'Type unrecorded × 378');
  const mixed=env.huntLootTotals([{ambers:3},{ambers:4,amberTypes:{amber:4}},{}]);
  assert.equal(mixed.ambers,null);
  assert.equal(env.amberBreakdown(mixed),'Plain × 4 · Type unrecorded × 3');
  for(const rows of [[],[{ambers:0,rawGold:0},{rawGold:0}]]){
    const loot=env.huntLootTotals(rows);
    assert.equal(loot.ambers,null);assert.equal(loot.rawGold,rows.length?0:null);assert.equal(env.amberBreakdown(loot),'');
  }
});

test('the cap-reaching kill fixes the XP checkpoint across later kills, room changes and archive merges', () => {
  const env = loadArchive();
  const data = vm.runInContext(`
    const caveMaps=new Map([['ordinary','Rat'],['sentry','Rat']]),state={};
    let now=0,updated=false;
    function elapsed(){return now}
    function kill(at,room,xp,charm,atCap=false){
      now=at;
      recordKillXp(xp,'Sonia',10,10,room,'Recruit',0,charm,98,1,false,atCap);
    }
    busy=true;
    kill(1000,'ordinary|',60,10);
    now=1500;observeBoundary('sentry|ordinary',0,now);
    kill(2000,'sentry|ordinary',100,20,true);
    const atCap=segmentRecords(2000).find(row=>row.xpCap);
    kill(3000,'sentry|ordinary',1000,200,true);
    rotateSegment(4000);
    kill(5000,'ordinary|',2000,300,true);
    rotateSegment(6000,true,true);
    ({atCap,rows:[...pendingSegments.values()].flat()})
  `, env);
  const closing = data.rows.find(row => row.xpCap);
  assert.equal(closing.xp,1100);
  assert.equal(closing.xpCap.ms,500);
  assert.equal(closing.xpCap.xp,100);
  assert.equal(data.rows.filter(row => row.xpCap).length,1);
  for(const merge of [env.mergeRunCheckpoint,env.sharedRun]){
    const retry = {...closing,xpCap:undefined};
    for(const [older,newer] of [[data.atCap,retry],[retry,data.atCap]]){
      const rows = data.rows.map(row => row===closing ? merge(older,newer) : row).toReversed();
      const summary=env.newHuntSummary('cap'), measures=env.huntMeasurements('cap');
      for(const row of rows){
        env.addHuntRow(summary,env.compactEvidenceRow(row));
        measures.add(row);
      }
      const hunt=env.summarizeHunt(summary);
      assert.equal(hunt.ms,6000);
      assert.equal(hunt.xpSample.ms,2000);
      assert.equal(hunt.xp,160);
      assert.equal(hunt.rankXp,130);
      assert.equal(hunt.rate,288000);
      assert.equal(measures.finish().report.xpSample.ms,2000);
    }
  }
});

test('Live Hunt navigation is opt-in and fires once per cave entry',()=>{
  const env=loadArchive(),visits=[];
  let enabled=false;
  env.localStorage={getItem:()=>String(enabled)};
  env.selectView=view=>visits.push(view);
  env.state={};env.resetLiveHunt=env.startTimer=env.stopTimer=()=>{};
  vm.runInContext("const caveMaps=new Map([['town',''],['cave','Rat'],['room2','Rat']]);observeBoundary('cave|',0,0)",env);
  assert.deepEqual(visits,[]);
  enabled=true;
  for(const room of ['town|','cave|','cave|','room2|','sentry|cave']){
    env.observeBoundary(room,0,0);
  }
  assert.deepEqual(visits,['live']);
});
