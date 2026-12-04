const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const env=vm.createContext({});
for(const file of ['display-number', 'weapon-data','role-ratings','tier-model','cave-catalog','cave-labels','database','shared-store','evidence-pickers','weapon-history','weapon-history-view','held-model','performance','weapon-mana','weapon-records']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter',file+'.js'),'utf8'),env);
}
function run(hunt,segment,actor,weapon,stats,extra={}){
  return {id:segment+'|'+actor,hunt,segment,actor,weapon,stats,source:'Capture',role:actor==='Sonia'?'Player':'mage',
    started:1,date:2,duration:60000,room:'test',cave:'Dragon 6',...extra};
}
const empty=()=>({skills:{},procs:{}});
test('capture prices the worn card and only its effective socket bonus',()=>{
  const probe=vm.createContext({setInterval(){}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../IdleTK-Browser-Meter/hunt-capture.js'),'utf8'),probe);
  const staff={identifier:'sa_san_dark_staff_ppp',mana:499200,work:{sockets:['well_crafted_yellow_amber']}};
  const player={equipment:[staff,{identifier:'helm',mana:800},{identifier:'charm',manaPct:7}],
    baseStats:{maxMana:500000},_socketManaPctRaw:20,maxMana:1267875,itemDefinitionForInstance:p=>p,
    level:1,classData:{levels:[{stats:{mana:600}}]}};
  const no=()=>null,check=floor=>probe.checkEquippedWeapon({player},player,null,no,no,no,no,()=>floor);
  // Other gear keeps 10% socket mana, 5% gear mana and the 5% meal.
  assert.equal(check(0).equippedItemMana,Math.round(1267875-500800*1.05*1.10*1.05));
  assert.equal(check(0).recruitManaFloor,1998);
  assert.equal(check(900000).recruitManaFloor,900000);
});
test('equipped mana credit follows the item, other attacks and the shared segment clock',()=>{
  const skills=(other,direct=0,support=0)=>({skills:{zap:{damage:other},'proc:dark_staff':{damage:direct},
    'Weapon support · dark staff':{damage:support}}});
  const cap={ms:60000,capMin:1000000,capMax:1000000},weapon='sa_san_dark_staff_ppp';
  const leader=run('a','first','Sonia',weapon,skills(1000,100,20),{mana:cap,
    weaponCheck:{item:weapon,key:'dark_staff',equippedItemMana:500000,recruitManaFloor:750000}});
  const recruit=run('a','first','Mage','dark_staff',skills(2000,300));
  const swap=run('a','second','Sonia','do',skills(1000),{mana:cap});
  const records=rows=>env.collectWeaponRecords([env.summarizeWeaponRecordHunt(rows)]);
  for(const rows of [[leader,recruit,swap],[recruit,leader,swap].map(r=>env.sentryArchiveRun({...r,archiveSentryOnly:true,sentryRoom:false}))]){
    const groups=records(rows),w=groups.find(w=>w.slot==='main'&&w.family==='dark_staff');
    assert.equal(w.manaDamage,800);
    assert.equal(env.recordDamage(w),120);assert.equal(w.ratedDamage,920);
    assert.equal(env.contributedDps(w),920/120);assert.equal(env.contributedDps(w.bestDps),920/120);
    assert.equal(groups.find(w=>w.slot==='recruit').manaDamage,0);
    assert.equal(groups.find(w=>w.family==='do').manaDamage,0);
  }
  assert.equal(env.archivedWeaponMana(weapon),499200);
  assert.equal(env.archivedWeaponMana('dark_staff'),13000);
  assert.equal(env.archivedWeaponMana('Sa san Dark staff++'),432640);
  assert.equal(env.archivedWeaponMana('sa_san_unread_staff_ppp'),null);
  const old={...leader,weaponCheck:undefined};
  const main=rows=>records(rows).find(w=>w.slot==='main');
  assert.equal(main([old]).manaDamage,399.36);
  assert.equal(main([{...old,mana:null}]).manaDamage,null);
  assert.equal(main([{...old,mana:null}]).ratedDamage,120);
  const mixed=records([{...leader,bagReading:'["dark_staff"]'}]);
  assert.equal(mixed.find(w=>w.slot==='main').manaDamage,400);
  assert.equal(mixed.find(w=>w.slot==='bag').manaDamage,0);
  assert.equal(mixed.find(w=>w.slot==='unknown').manaDamage,null);
  assert.equal(mixed.reduce((n,w)=>n+(w.ratedDamage||0),0),520);
  const missing={...old,stats:undefined,weaponStats:{skills:{'proc:dark_staff':{damage:100}}}};
  const partial=main([old,{...missing,segment:'legacy'}]);
  assert.equal(partial.manaDamage,399.36);assert.equal(partial.manaMissing,true);
  assert.equal(main([{...leader,stats:empty()}]).manaDamage,0);
});
test('slot uptime pools sampled seconds and keeps missing, unresolved and sampled-zero records distinct',()=>{
  const sample=(effects,observedMs=40000)=>({observedMs,effects});
  const hunts=[
    [run('A','a','Sonia','do',empty(),{weaponBuffs:sample({do:20000}),mobDebuffs:sample({winter_scepter:10000})}),
     run('A','a','M','winter_scepter',empty(),{mobDebuffs:sample({winter_scepter:5000},10000)}),
     run('A','a','N','winter_scepter',empty()),
     run('A','b','Sonia','do',empty(),{cave:'Dragon 5',weaponBuffs:sample({do:0},10000)}),
     run('A','c','Sonia','do',empty(),{stats:{...empty(),buffs:{Stealth:{ms:14000}}}})],
    [run('B','d','Sonia','winter_scepter',empty(),{bagReading:'["winter_scepter"]',mobDebuffs:sample({winter_scepter:30000})})],
    [run('C','e','Sonia','winter_scepter',empty(),{mobDebuffs:sample({'Weapon armor break':30000})})],
    [run('D','f','Sonia','rare_staff',empty(),{weaponCheck:{item:'rare_staff',key:'winter_scepter'},mobDebuffs:sample({winter_scepter:0})})],
    [run('E','g','Sonia','do',empty(),{bagReading:'["spectral_leaf"]',weaponBuffs:sample({spectral_leaf:12000,do:0})})]
  ].map(rows=>env.summarizeWeaponRecordHunt(rows));
  const records=(cave)=>env.collectWeaponRecords(hunts,cave);
  const find=(rows,key,slot)=>rows.find(w=>w.family===key&&w.slot===slot);
  const all=records(),blade=find(all,'do','main'),recruit=find(all,'winter_scepter','recruit');
  assert.equal(blade.uptime.buff.activeMs,20000);assert.equal(blade.uptime.buff.observedMs,90000);
  assert.equal(env.uptimePercent(find(records('Dragon 5'),'do','main'),'buff'),0);
  assert.equal(recruit.uptime.debuff.observedMs,40000);assert.equal(env.uptimePercent(recruit,'debuff'),25);
  assert.equal(env.uptimePercent(find(all,'winter_scepter','unknown'),'debuff'),75);
  assert.equal(env.uptimePercent(find(all,'winter_scepter','main'),'debuff'),null);
  assert.equal(env.uptimePercent(find(all,'rare_staff','main'),'debuff'),0);
  assert.equal(env.uptimePercent(find(all,'spectral_leaf','bag'),'buff'),30);
  assert.equal(env.uptimePercent(find(all,'spectral_leaf','bag'),'debuff'),null);
});
test('individual riders survive legacy overlap and only measured unions count toward combined uptime',()=>{
  const d={observedMs:30000,effects:{'Spear Trap · Pin':10000,'Spear Trap · Bleed':20000}};
  const h=(id,effects)=>env.summarizeWeaponRecordHunt([run(id,id,'Mage','destiny_spear',empty(),{mobDebuffs:effects})]);
  const [w]=env.collectWeaponRecords([h('old',d),h('new',{...d,weaponMs:{destiny_spear:22500}})]);
  assert.equal(env.uptimePercent(w,'debuff'),75);assert.equal(w.uptime.debuff.sampledMs,60000);
  assert.equal(w.uptime.debuff.effects['Spear Trap · Bleed'],40000);
  assert.equal(env.uptimePercent(w.hunts.find(r=>r.id==='old'),'debuff'),null);
});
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

test('slot records pool counts by wielder time and choose distinct peak hunts for PPM and contributed damage',()=>{
  function proc(amount,support,casts){
    return {skills:{'proc:winter_scepter':{damage:amount},'Weapon support · winter scepter':{damage:support}},
      procs:{natural:{casts,damage:amount},'natural|winter_scepter':{casts,damage:amount}}};
  }
  const first=env.summarizeWeaponRecordHunt([
    run('A','a','Sonia','winter_scepter',proc(60,20,2)),
    run('A','a','One','winter_scepter',proc(35,20,3)),
    run('A','a','Two','sa_san_winter_scepter_pp',proc(30,15,3)),
    run('A','b','One','winter_scepter',proc(30,20,2),{cave:'Dragon 5'}),
    run('A','b','Sonia','dark_staff',{...proc(12,18,2),bags:{winter_scepter:{ms:30000,natural:2,overcharges:0}}},{bagReading:'["winter_scepter"]'})
  ]);
  const second=env.summarizeWeaponRecordHunt([run('B','x','One','winter_scepter',proc(15,5,7),{duration:30000})]);
  const groups=env.collectWeaponRecords([first,second]),recruit=groups.find(w=>w.slot==='recruit');
  assert.equal(recruit.hunts.length,2);
  assert.equal(env.recordDamage(recruit),170);
  assert.equal(recruit.support,60);
  assert.equal(recruit.natural,15);
  assert.equal(env.recordPpm(recruit),15/3.5);
  assert.equal(recruit.bestDps.id,'A');assert.equal(recruit.bestPpm.id,'B');
  assert.equal(env.contributedDps(recruit.bestDps),150/120);assert.equal(env.recordPpm(recruit.bestPpm),14);
  assert.equal(env.recordDamage(groups.find(w=>w.slot==='main'&&w.family==='winter_scepter')),80);
  const bag=groups.find(w=>w.slot==='bag');
  assert.equal(env.recordDamage(bag),30);assert.equal(env.recordPpm(bag),4);
  assert.equal(env.recordDamage(env.collectWeaponRecords([first,second],'Dragon 5')[0]),50);
});

test('contributed DPS ranks a shorter higher-rate hunt first and pairs credit with the shared damage clock',()=>{
  const weapon='winter_scepter';
  const stats=(direct,support)=>({skills:{'proc:winter_scepter':{damage:direct},'Weapon support · winter scepter':{damage:support}}});
  const hunt=(...rows)=>env.summarizeWeaponRecordHunt(rows);
  const records=[
    hunt(run('long','a','One',weapon,stats(800,400),{duration:120000})),
    hunt(run('short','b','One',weapon,stats(100,300),{duration:10000}),
      run('short','b','Two',weapon,stats(100,100),{duration:10000}),
      run('short','swap','One','ice_sabre',empty(),{duration:10000,cave:'Dragon 5'}),
      run('short','bad','One',weapon,stats(9000,1500),{duration:3000}),
      run('short','bad','Two',weapon,undefined,{duration:3000})),
    hunt(run('untimed','c','One',weapon,stats(1000000,1),{duration:0}))
  ];
  const get=cave=>env.collectWeaponRecords(records,cave).find(w=>w.family===weapon);
  const w=get('');
  assert.equal(w.averageDps,20);assert.equal(w.dpsHunts,2);
  assert.equal(w.bestDps.id,'short');assert.equal(env.contributedDps(w.bestDps),600/20);
  assert.equal(env.contributedDps(w),1800/140);assert.equal(env.contributedDps(get('Dragon 6').bestDps),600/10);
  assert.equal(env.contributedDps(w.hunts.find(h=>h.id==='untimed')),null);
  assert.equal(env.recordDamage(w),1012301);
  assert.equal(env.contributedDps(env.collectWeaponRecords(records,'Dragon 5')[0]),0);
});

test('timing-only, missing and unattributable readings remain distinct from measured zero',()=>{
  const hunt=env.summarizeWeaponRecordHunt([
    run('A','a','One','winter_scepter',undefined),
    run('A','a','Two','ice_sabre',empty()),
    run('A','a','Sonia','Effect · dark_staff',{skills:{'proc:dark_staff':{damage:10}}}),
    run('A','b','Three','do',{skills:{'Leaf charge':{damage:100}},procs:{}})
  ]);
  const groups=env.collectWeaponRecords([hunt]),get=key=>groups.find(w=>w.family===key);
  assert.equal(env.recordDamage(get('winter_scepter')),null);assert.equal(env.recordPpm(get('winter_scepter')),null);
  assert.equal(env.recordDamage(get('ice_sabre')),0);assert.equal(env.recordPpm(get('ice_sabre')),0);
  assert.equal(get('dark_staff').slot,'unknown');assert.equal(env.recordDamage(get('dark_staff')),10);
  assert.equal(get('spectral_leaf'),undefined);
});

test('one effect in both Poet slots credits shared damage once and keeps independent slot counters',()=>{
  for(const held of ['winter_scepter','rare_staff']){
    const row=run('A','a','Sonia',held,{
      skills:{'proc:winter_scepter':{damage:200},'Weapon support · winter scepter':{damage:50}},
      procs:{'natural|winter_scepter':{casts:8},'forced|winter_scepter':{casts:4}},
      bags:{winter_scepter:{ms:30000,natural:3,overcharges:1}}
    },{bagReading:'["sa_san_winter_scepter"]',weaponCheck:{item:held,key:'winter_scepter'}});
    const groups=env.collectWeaponRecords([env.summarizeWeaponRecordHunt([row])]);
    const main=groups.find(w=>w.slot==='main'),bag=groups.find(w=>w.slot==='bag'),unknown=groups.find(w=>w.slot==='unknown');
    assert.equal(main.family,held);assert.equal(env.recordPpm(main),8);assert.equal(env.recordPpm(bag),8);
    assert.equal(env.recordDamage(main),null);assert.equal(env.recordDamage(bag),null);
    assert.equal(env.recordDamage(unknown),250);assert.equal(env.recordPpm(unknown),null);
  }
});

test('trigger rates pool only timed counts and preserve distinct best hunts and bag roll denominators',()=>{
  const bagRow=(hunt,ms,casts,forced,rolls)=>run(hunt,hunt,'Sonia','dark_staff',{
    skills:{'proc:winter_scepter':{damage:1000}},bags:{winter_scepter:{ms,natural:casts,overcharges:forced,rolls}},
    procs:{'natural|winter_scepter':{casts,damage:700},'forced|winter_scepter':{casts:forced,damage:300}}
  });
  const hunts=[bagRow('a',120000,8,2,20),bagRow('b',30000,1,3,10),bagRow('c',0,4,1,5)];
  const w=env.collectWeaponRecords(hunts.map(row=>env.summarizeWeaponRecordHunt([row]))).find(w=>w.slot==='bag');
  assert.equal(w.triggers.natural.count,13);assert.equal(env.triggerPpm(w,'natural'),9/2.5);
  assert.equal(w.triggers.overcharge.count,6);assert.equal(env.triggerPpm(w,'overcharge'),5/2.5);
  assert.equal(env.triggerPpm(w,'retribution'),null);assert.equal(env.recordPpm(w),14/2.5);
  assert.equal(w.bestTrigger.natural.hunt,'a');assert.equal(w.bestTrigger.overcharge.hunt,'b');
  assert.equal(w.bagSuccesses,13);assert.equal(w.bagRolls,35);
  assert.equal(w.triggers.overcharge.pairedDamage,900);assert.equal(w.triggers.overcharge.pairedCasts,6);
  assert.equal(env.recordDamage(w),3000);
});

test('Retribution merges overlapping counters and weights linked target and damage samples by segment',()=>{
  const recruit=(segment,count,linked,point,damage)=>run('h',segment,'One','winter_scepter',{
    skills:{'proc:winter_scepter':{damage}},
    procs:{forced:{casts:count,damage},'forced|winter_scepter':{casts:count,damage}},
    activations:{'Retribution|winter_scepter':{count,linked,points:[point]}}
  });
  const hunt=env.summarizeWeaponRecordHunt([recruit('a',4,3,[2,100],200),recruit('b',2,1,[6,300],100),
    run('h','c','One','winter_scepter',{procs:{'forced|winter_scepter':{casts:1}}})]);
  const [w]=env.collectWeaponRecords([hunt]);const t=w.triggers.retribution;
  assert.equal(t.count,7);assert.equal(env.triggerPpm(w,'retribution'),7/3);assert.equal(env.triggerPpm(w,'overcharge'),null);
  assert.equal(t.damage,300);assert.equal(t.pairedDamage/t.pairedCasts,50);
  assert.equal(t.points,2);assert.equal(t.linked,4);assert.equal(t.observed,6);
  assert.equal(t.targets/t.represented,3);assert.equal(t.immediateDamage/t.represented,150);
});

test('source-only records preserve unknown counts and named samples on unresolved forced activations',()=>{
  const rows=[run('a','t','Unidentified','winter_scepter',{procs:{'forced|winter_scepter':{casts:4,damage:200}},
    activations:{'Retribution|winter_scepter':{count:1,linked:0,points:[]}}},{role:''}),
    run('b','s','Mage','dark_staff',{activations:{'Natural|dark_staff':{count:2,linked:0,points:[]}}}),
    run('c','s','Mage','ice_sabre',{procs:{'forced|ice_sabre':{damage:200}}})];
  const groups=env.collectWeaponRecords(rows.map(r=>env.summarizeWeaponRecordHunt([r])));
  const unknown=groups.find(w=>w.slot==='unknown'),natural=groups.find(w=>w.family==='dark_staff'),damage=groups.find(w=>w.family==='ice_sabre');
  assert.equal(unknown.triggers.retribution.count,1);assert.equal(unknown.triggers.forced.count,3);
  assert.equal(unknown.triggers.retribution.damage,null);assert.equal(unknown.triggers.forced.damage,null);
  assert.equal(unknown.unassignedTriggerDamage,200);
  assert.equal(env.recordForcedPpm(unknown),4);
  assert.equal(env.triggerPpm(natural,'natural'),2);assert.equal(natural.triggers.retribution,undefined);
  assert.equal(damage.triggers.retribution.count,null);assert.equal(env.triggerPpm(damage,'retribution'),null);
});

test('shared Poet effects keep natural samples in their own slots and unlocated eruption damage and samples together',()=>{
  const samples={'Natural|winter_scepter':{count:4,linked:1,points:[[2,10]]},
    'Bag natural|winter_scepter':{count:2,linked:1,points:[[3,20]]},'Overcharge|winter_scepter':{count:3,linked:2,points:[[7,80],[9,100]]}};
  const row=run('h','s','Sonia','winter_scepter',{procs:{'natural|winter_scepter':{casts:6,damage:500},
    'forced|winter_scepter':{casts:3,damage:300}},activations:samples,bags:{winter_scepter:{ms:30000,natural:2,overcharges:1,rolls:8}}});
  const groups=env.collectWeaponRecords([env.summarizeWeaponRecordHunt([row])]);
  const main=groups.find(w=>w.slot==='main'),bag=groups.find(w=>w.slot==='bag'),unknown=groups.find(w=>w.slot==='unknown');
  assert.equal(env.triggerPpm(main,'natural'),4);assert.equal(env.triggerPpm(main,'overcharge'),2);
  assert.equal(env.triggerPpm(bag,'natural'),4);assert.equal(env.triggerPpm(bag,'overcharge'),2);
  assert.equal(main.triggers.natural.targets,2);assert.equal(bag.triggers.natural.targets,3);
  assert.equal(unknown.triggers.overcharge.damage,300);assert.equal(unknown.triggers.overcharge.observed,3);
  assert.equal(main.triggers.overcharge.damage,null);assert.equal(bag.triggers.overcharge.observed,null);
  assert.equal(unknown.triggers.overcharge.count,null);assert.equal(bag.bagRolls,8);
});
