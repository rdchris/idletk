const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const env=vm.createContext({});
for(const file of ['weapon-data','role-ratings','tier-model','cave-catalog','cave-labels','database','shared-store','weapon-history','weapon-history-view']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),env);
}
function run(hunt,segment,actor,weapon,stats,extra={}){
  return {id:segment+'|'+actor,hunt,segment,actor,weapon,stats,source:'Capture',role:actor==='Sonia'?'Player':'mage',
    started:1,date:2,duration:60000,room:'test',cave:'Dragon 6',...extra};
}
const empty=()=>({skills:{},procs:{}});
test('counts shared hunt time once, keeps direct and support credit disjoint and uses the bag roll denominator',()=>{
  const scepter={bags:{winter_scepter:{ms:30000,natural:2,overcharges:1,rolls:8}},
    skills:{'proc:winter_scepter':{damage:120},'Weapon support · winter scepter':{damage:60},zap:{damage:900}},
    procs:{natural:{casts:2,damage:100},'natural|winter_scepter':{casts:2,damage:100},'forced|winter_scepter':{casts:1,damage:20}},
    activations:{'Bag natural|winter_scepter':{count:2,linked:2,points:[[1,10],[2,90]]}}};
  const debuff={observedMs:50000,anyMs:40000,effects:{winter_scepter:30000,Scourge:20000}};
  const rows=[run('h','a','Sonia','dark_staff',scepter,{mobDebuffs:debuff}),
    run('h','a','Mage','sa_san_winter_scepter_pp',{skills:{'Weapon · winter_scepter':{damage:60}},procs:{'natural|winter_scepter':{casts:3}}},{mobDebuffs:debuff}),
    run('h','b','Sonia','dark_staff',empty(),{bagReading:'[]'})];
  const [record]=env.summarizeWeaponHunt(rows),w=env.combineWeaponHistory([record]).find(w=>w.family==='winter_scepter');
  assert.equal(record.ms,120000);assert.equal(w.fullHunts,1);assert.equal(w.fullDamage/w.fullMs*1000,2);
  assert.equal(w.direct,180);assert.equal(w.support,60);assert.equal(w.natural,5);assert.equal(w.forced,1);
  assert.equal(w.observed,90000);assert.equal(w.bagNatural/w.rolls,.25);assert.equal(w.up/w.polled,.6);
  assert.equal(w.polled,50000);assert(w.items.includes('sa_san_winter_scepter_pp'));
});
test('historical timing-only segments keep their weapons and leave whole-hunt DPS and unobserved timers unknown',()=>{
  const rows=[run('h','a','Sonia','dark_staff',{skills:{'proc:dark_staff':{damage:600}},procs:{}}),
    run('h','b','Sonia','dark_staff',undefined,{sentryRoom:false,archiveSentryOnly:true}),
    run('other','x','Sonia','dark_staff',empty(),{cave:'Dragon 5'})];
  const groups=env.combineWeaponHistory([...env.summarizeWeaponHunt(rows.slice(0,2)),...env.summarizeWeaponHunt(rows.slice(2))]);
  const w=groups.find(w=>w.cave==='Dragon 6');
  assert.equal(w.covered,60000);assert.equal(w.ms,120000);assert.equal(w.fullHunts,0);
  assert.equal(w.direct/w.covered*1000,10);assert.equal(w.polled,0);assert.equal(w.countMs,60000);
  assert.equal(groups.length,2);assert.equal(groups.find(w=>w.cave==='Dragon 5').fullDamage,0);
});
test('ordinary rooms retain only weapon evidence for future hunts, backup and restore',()=>{
  const fields={archiveSentryOnly:true,sentryRoom:false,hits:5,damage:90};
  const row=run('h','s','Sonia','dark_staff',{skills:{zap:{damage:60},'proc:dark_staff':{damage:30}},procs:{}},fields);
  const saved=env.sentryArchiveRun(row);
  assert.equal(saved.stats,undefined);assert.equal(saved.damage,0);
  assert.equal(saved.weaponStats.skills.zap,undefined);
  const [r]=env.summarizeWeaponHunt([env.sentryArchiveRun(saved)]);
  assert.equal(r.covered,r.ms);assert.equal(r.weapons[0][1].direct,30);
  const legacy=env.archiveEvidenceRun({...row,archiveSentryOnly:false});
  assert.equal(legacy.weaponStats.skills['proc:dark_staff'].damage,30);
});
test('overlapping historical riders require a union, and a generic armor break cannot identify Winter’s Scepter',()=>{
  const d={observedMs:60000,anyMs:50000,effects:{'Spear Trap · Pin':20000,'Spear Trap · Bleed':30000,'Weapon armor break':40000}};
  const rows=[run('h','a','Mage','destiny_spear',empty(),{mobDebuffs:d}),run('h','a','Sonia','winter_scepter',empty())];
  const get=(family)=>env.combineWeaponHistory(env.summarizeWeaponHunt(rows)).find(w=>w.family===family);
  assert.equal(get('destiny_spear').polled,0);
  assert.equal(get('winter_scepter').up,0);assert.equal(get('winter_scepter').polled,60000);
  rows[0].mobDebuffs={...d,weaponMs:{destiny_spear:35000}};
  assert.equal(get('destiny_spear').up,35000);assert.equal(get('destiny_spear').polled,60000);
});
test('same-duration restores keep weapon detail in either order without extending it across missing time',()=>{
  const timing=run('h','segment','Sonia','dark_staff',undefined,{archiveSentryOnly:true,sentryRoom:false});
  const rich={...timing,date:1,weaponStats:{skills:{'proc:dark_staff':{damage:200}}}};
  for(const merge of [env.mergeRunCheckpoint,env.sharedRun]){
    for(const [a,b] of [[timing,rich],[rich,timing]])assert.equal(merge(a,b,true).weaponStats.skills['proc:dark_staff'].damage,200);
    assert.equal(merge(rich,{...timing,duration:120000},true).weaponStats,undefined);
  }
});
test('weighted median retains live-meter behavior for even samples and weights sampled segments',()=>{
  assert.equal(env.weightedWeaponMedian([[1,25,1],[3,75,1]],0),2);
  assert.equal(env.weightedWeaponMedian([[1,25,1],[3,75,3]],1),75);
  assert.equal(env.weightedWeaponMedian([],1),null);
  assert.match(env.weaponMechanics('winter_scepter',false).forced,/neither applies nor refreshes/);
  assert.match(env.weaponMechanics('winter_scepter',false).natural,/30 seconds/);
  assert.match(env.weaponMechanics('ilbon_knife',false).forced,/no damage Overcharge/);
});
