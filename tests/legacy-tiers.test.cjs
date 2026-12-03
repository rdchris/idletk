const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({});
for(const file of ['display-number', 'database','performance','weapon-data','tier-catalog','held-model','role-ratings','tier-model','poet-dps','tier-cycle'])
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);

function hunt(number,{duration=60000,finished=false,room='Sentry',segment='room',size=4}={}){
  const started=number*1000000,id='hunt-'+number;
  const common={hunt:id,started,date:started+duration,duration,room,segment:id+segment,size,
    lineup:'Leaf / Axe / Other',source:'Capture',finished,role:'rogue'};
  return [
    {...common,id:common.segment+'|Leaf',actor:'Leaf',weapon:'sa_san_spectral_leaf',rawDamage:400,damage:1250,
      stats:{skills:{'Weapon · spectral_leaf':{damage:100},'Weapon support · spectral leaf':{damage:850},'Swing / on-hit':{damage:300}},
        procs:{natural:{damage:100},'natural|spectral_leaf':{damage:100}}}},
    {...common,id:common.segment+'|Axe',actor:'Axe',weapon:'white_moon_axe',rawDamage:1000,damage:1000,
      stats:{skills:{'proc:white_moon_axe':{damage:1000}}}}
  ];
}
function results(rows,options={}){
  const study=ctx.makeTierStudy({now:1e9,...options});
  rows.forEach(study.add);
  return study.finish();
}
const leaf=study=>study.catalog.get('["four","spectral_leaf"]');

test('recommendations start from role predictions, then show promotions, demotions and confirmations',()=>{
  const predicted=results([]);
  const rows=[1,2,3].flatMap(n=>hunt(n,{finished:true}));
  for(const r of rows){
    if(r.actor==='Leaf')Object.assign(r,{weapon:'dark_staff',rawDamage:2000,damage:2000,
      stats:{skills:{'proc:dark_staff':{damage:2000}}}});
  }
  const before=results(rows.slice(0,4)),after=results(rows);
  const moves=ctx.compareTierRatings(before,after);
  assert.deepEqual(moves.filter(c=>c.role==='four').map(c=>[c.id,c.previous,c.next,c.source]).sort().flat(2).join('/'),
    'dark_staff/B/S/Observed/white_moon_axe/S/C/Observed');
  assert.equal(ctx.compareTierRatings(predicted,before).length,0);
  const confirmations=ctx.compareTierRatings(predicted,results([1,2,3].flatMap(n=>hunt(n,{finished:true}))));
  assert.ok(confirmations.some(c=>c.id==='spectral_leaf'&&c.previous==='S'&&c.next==='S'&&c.previousSource==='Predicted'));
  assert.ok(moves.every(c=>c.role==='four'));
  assert.equal(ctx.weaponRecommendation(leaf(after)).source,'Predicted');
});

test('later recorded starts close markerless hunts; the latest checkpoint stays out, even in shuffled hunt order',()=>{
  const rows=[1,4,3,2].flatMap(n=>hunt(n));
  const e=leaf(results(rows));
  assert.equal(e.observedGrade,true);
  assert.equal(e.tier,'S');
  assert.equal(e.score,.95);
  assert.equal(e.recorded.hunts,3);
  assert.equal(e.recorded.direct,300);
  assert.equal(e.recorded.support,2550);
  assert.equal(e.fieldSamples.length,3);
  const cutoff=leaf(results(rows,{asOf:3500000,now:3500000}));
  assert.equal(cutoff.fieldSamples.length,2);
  assert.equal(cutoff.tier,undefined);
  assert.equal(ctx.compareTierRatings(results([]),results(rows)).find(c=>c.name.includes('Spectral')).reason.includes('3 group or raid hunts'),true);
});

test('legacy named direct hits can be shown without treating unknown support as zero',()=>{
  const rows=[1,2,3].flatMap(n=>hunt(n,{finished:true})).filter(r=>r.actor==='Axe');
  for(const r of rows)delete r.rawDamage;
  const e=results(rows).catalog.get('["four","white_moon_axe"]');
  assert.equal(e.directOnly.direct,3000);
  assert.equal(e.directOnly.hunts,3);
  assert.equal(e.recorded,undefined);
  assert.equal(e.tier,undefined);
});

test('a Winter scepter can beat a stronger direct proc on its armor-break credit',()=>{
  const rows=[1,2,3].flatMap(n=>hunt(n,{finished:true}));
  for(const r of rows.filter(r=>r.actor==='Leaf')){
    Object.assign(r,{weapon:'sa_san_winter_scepter_pp',damage:1500,rawDamage:100,stats:{skills:{
      'proc:winter_scepter':{damage:100},'Weapon support · winter scepter':{damage:1000},
      'Skill support · Scourge':{damage:400}
    },procs:{natural:{damage:100}}}});
  }
  const data=results(rows).catalog,winter=data.get('["four","winter_scepter"]');
  assert.equal(winter.tier,'S');assert.equal(data.get('["four","white_moon_axe"]').tier,'A');
  assert.equal(winter.recorded.direct,300);assert.equal(winter.recorded.support,3000);
  assert.equal(winter.fieldSamples[0].direct+winter.fieldSamples[0].support,1100);
});

test('the held weapon and active bag relic get only their own credited damage',()=>{
  const r=hunt(1,{finished:true})[0];
  Object.assign(r,{role:'Player',actor:'Sonia',weapon:'dark_staff',damage:1100,rawDamage:400,stats:{
    bags:{winter_scepter:{ms:r.duration}},skills:{'Weapon · dark_staff':{damage:300},
      'proc:winter_scepter':{damage:100},'Weapon support · winter scepter':{damage:700}}
  }});
  const data=results([r]).catalog,bag=data.get('["bag","winter_scepter"]'),held=data.get('["held","dark_staff"]');
  assert.equal(bag.support,700);assert.equal(bag.recorded.support,700);assert.equal(bag.direct,100);
  assert.equal(held.support,0);assert.equal(held.recorded.support,0);assert.equal(held.direct,300);
});

test('relic swap grades keep the other active relic fixed and exclude pooled duplicate copies',()=>{
  function swap(number,first,second,damage){
    const [player,ally]=hunt(number,{finished:true,size:2});
    const relics=[first,second];
    const setup=[1e6,8e6,99,[],relics,[]];
    Object.assign(player,{actor:'Sonia',role:'Player',weapon:'dark_staff',lfg:6,rawDamage:damage,damage,
      bagReading:JSON.stringify(relics),heldControl:JSON.stringify(setup),
      mana:{ms:player.duration,capMin:10e6,capMax:10e6},
      stats:{bags:Object.fromEntries(relics.map(key=>[key,{ms:player.duration}])),
        skills:{['proc:'+first]:{damage}}}});
    return [player,ally];
  }
  const destiny=[1,2,3].flatMap(i=>swap(i,'destiny_spear','winter_scepter',1200));
  const zibong=[4,5,6].flatMap(i=>swap(i,'zibong_staff','winter_scepter',960));
  const different=[7,8,9].flatMap(i=>swap(i,'zibong_staff','spectral_leaf',1400));
  const duplicate=[10,11,12].flatMap(i=>swap(i,'zibong_staff','zibong_staff',5000));
  const read=rows=>results(rows).catalog.get('["bag","zibong_staff"]');
  assert.equal(read([...destiny,...different,...duplicate]).tier,undefined);
  const grade=read([...destiny,...zibong,...different,...duplicate]);
  assert.equal(grade.score,.8);
  assert.equal(grade.tier,'B');
  assert.equal(grade.recorded.hunts,9);
});

test('held and bag copies of the same family require slot-tagged damage for individual credit',()=>{
  const row=hunt(1,{finished:true})[0];
  Object.assign(row,{actor:'Sonia',role:'Player',weapon:'dark_staff',rawDamage:500,damage:500,
    bagReading:'["dark_staff","destiny_spear"]',
    stats:{bags:{dark_staff:{ms:60000},destiny_spear:{ms:60000}},
      skills:{'proc:dark_staff':{damage:400,slots:{main:250,bag:150}},'proc:destiny_spear':{damage:100}}}});
  const read=role=>results([row]).catalog.get(JSON.stringify([role,'dark_staff']));
  assert.equal(read('held').recorded.direct,250);
  assert.equal(read('bag').recorded.direct,150);
  delete row.stats.skills['proc:dark_staff'].slots;
  assert.equal(read('held').recorded,undefined);
  assert.equal(read('bag').recorded,undefined);
});

test('buff credit follows the provider and an unmeasured Vanish is distinct from a measured zero',()=>{
  const row=hunt(1,{finished:true})[0];
  row.damage+=50;row.stats.skills['Leaf charge']={damage:50};
  const source=leaf(results([row])).recorded;
  assert.equal(source.direct,100);assert.equal(source.support,850);
  Object.assign(row,{weapon:'do',damage:1000,stats:{skills:{zap:{damage:1000}}}});
  const get=()=>results([row]).catalog.get('["four","do"]');
  assert.equal(get().recorded,undefined);assert.equal(get().unmeasuredBuff.hunts,1);
  row.stats.skills['Weapon support · do']={damage:0};
  assert.equal(get().recorded.support,0);
  row.stats.skills['Weapon support · do'].damage=500;row.damage+=500;
  assert.equal(get().recorded.support,500);assert.equal(get().recorded.direct,0);
});

test('overlapping named snapshot sightings stay separate from hunt credit and respect room filters',()=>{
  const rows=hunt(1).map(r=>({...r,source:'Legacy snapshot'}));
  const data=results([...rows,...rows]);
  assert.equal(data.snapshotHunts.get('spectral_leaf').size,1);
  assert.equal(leaf(data).hunts,0);
  assert.equal(leaf(data).tier,undefined);
  assert.equal(results(rows,{room:'Sentry'}).snapshotHunts.size,0);
});

test('room segments pool shared time once per hunt; filters and the one-minute threshold apply',()=>{
  const rows=[1,2,3].flatMap(n=>[
    ...hunt(n,{duration:30000,segment:'a',room:'A',finished:true}),
    ...hunt(n,{duration:30000,segment:'b',room:'B',finished:true})]);
  assert.equal(leaf(results(rows)).fieldSamples.length,3);
  assert.equal(leaf(results(rows.slice(0,4))).fieldSamples.length,1);
  assert.equal(leaf(results(rows,{room:'A'})).recorded,undefined);
  assert.equal(leaf(results(rows,{testGroup:'raid'})).tier,undefined);
  assert.equal(leaf(results(rows.map(r=>({...r,segment:r.segment+r.actor})))).fieldSamples,undefined);
});

test('loadout conflicts, party totals, unplaced snapshots, and solo hunts cannot supply a recruit grade',()=>{
  const rows=[1,2,3].flatMap(n=>hunt(n,{finished:true}));
  for(const change of [
    r=>({...r,activeProc:'dark_scimitar'}),
    r=>({...r,stats:undefined}),
    r=>({...r,source:'Legacy snapshot'}),
    r=>({...r,weapon:'Effect · '+r.weapon}),
    r=>({...r,size:1,lineup:''})
  ])assert.equal(leaf(results(rows.map(change))).fieldSamples,undefined);
});

test('a matched swap on the same wearer takes priority over a same-hunt grade',()=>{
  const rows=[];
  for(let n=1;n<=6;n++){
    const pair=hunt(n,{finished:true}),first=pair[0];
    if(n>3)Object.assign(first,{weapon:'sa_san_winter_scepter',damage:2000,rawDamage:2000,
      stats:{skills:{'proc:winter_scepter':{damage:2000}}}});
    const party=[...pair,...['Sonia','Other'].map(actor=>({...first,id:first.segment+'|'+actor,actor,
      role:actor==='Sonia'?'Player':'warrior',weapon:'dark_staff',damage:0,rawDamage:0,stats:{skills:{}}}))];
    rows.push(...party.map(r=>({...r,lfg:6,mana:{capMin:1e6,capMax:1e6,ms:r.duration}})));
  }
  const e=leaf(results(rows));
  assert.equal(e.fieldSamples.length,3);
  assert.equal(e.fieldSamples[0].value,.95);
  assert.ok(e.scores.length);
  assert.equal(e.observedGrade,undefined);
  assert.equal(e.tier,'D');
});
