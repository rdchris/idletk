const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function context(){
  const env=vm.createContext({crypto,setInterval(){},elapsed:()=>1000,caveMaps:new Map([['s','Dragon']]),
    sentryMaps:new Map([['s',true]]),roomNames:new Map(),live:{people:new Map()},currentCaveTitle:()=>'Dragon 6',updated:false});
  for(const f of ['display-number','database','weapon-data','tier-catalog','held-model','role-ratings','tier-model',
    'poet-dps','performance','hunt-insights','mob-debuffs','journal','legendary','hunt-capture','client-bindings','client-builds','model','support'])
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+f+'.js','utf8'),env,{filename:f+'.js'});
  vm.runInContext("activeCave='Dragon';context='s|';busy=true",env);
  return env;
}
test('current profile captures the time, live reach and empty turns before the return guard',()=>{
  const env=context(),profile=env.clientProfile(null);
  const action=profile.site(vm.runInContext("supportSites.find(p=>p.kind==='poet-retribution')",env)).action;
  assert.equal(action,"tracker.cast(h,'Retribution',p)");
  const meter=fs.readFileSync('IdleTK-Browser-Meter/meter.js','utf8');
  const trace=profile.code(meter.match(/if\(p.kind==='forced'\)trace=profile.code\("([^"]+)"/)[1]);
  const events=[],activations=env.makeActivationObserver((...v)=>events.push(v));
  const actor=name=>({_isRecruit:true,_alive:true,name,_weaponProc:{key:name},_procActor:{_isRecruit:true,name}});
  const first=actor('A'),second=actor('B'),last=actor('C'),outside=actor('D');
  const e={_mapId:'s',_troopAllies:[first,{},second,last,outside]};
  const x={alive:true},y={alive:true},monsters=[x,y];
  function turn(member,s=100){
    const a=member._procActor,t=member._weaponProc;
    function w_(scene,who,range){
      assert.equal(scene,e);assert.equal(range,10);
      return who.name==='D'?[]:monsters.filter(m=>m.alive);
    }
    const n=w_(e,a,10);
    vm.runInNewContext(trace,{tracker:{activations},s:a,e,t,a:s,n,K_:w_,ZS:10});
    activations.finish(a);
  }
  turn(first);x.alive=false;turn(second);y.alive=false;turn(last);turn(outside);
  turn(last,101);
  assert.deepEqual(events.filter(v=>v[0]==='weapon-turn').map(v=>v.slice(3,6)),
    [[1,2,0],[2,1,1],[3,0,2],[4,0,0],[3,0,0]]);
  assert.equal(events.filter(v=>v[0]==='activation-sample').length,2);
  assert.equal(events[0][6],'s|');
});
test('identical weapons split by slot, delayed hits stay unresolved, only direct legendary damage is shown',()=>{
  const env=context(),b=env.benchActor('Sonia');
  Object.assign(b,{position:0,weapon:'dark_staff',weaponCheck:{key:'dark_staff',rarity:'legendary'},
    weaponBags:[1,2].map(position=>({key:'dark_staff',position,item:'dark_staff'}))});
  const hit={side:'Outgoing',actor:'Sonia',role:'Player',skill:'proc:dark_staff',origin:'forced',item:'dark_staff',amount:50,effectiveAmount:25};
  for(const procIndex of [0,1,2,undefined])env.journalHit({...hit,procIndex});
  env.journalHit({...hit,skill:'Weapon support · dark staff',support:true,effectSlot:'main',origin:''});
  for(const skill of ['proc:ice_robes','Basic swing','Skill support · Retribution','Leaf charge'])env.journalHit({...hit,skill});
  const rows=env.legendaryRows([['Sonia',b.stats]]);
  assert.equal(rows.map(env.positionLabel).join(','),'Main hand,Bag 1,Bag 2,Slot unknown');
  assert.equal(rows.reduce((n,p)=>n+p.damage,0),200);
  const effective=env.legendaryRows([['Sonia',env.effectiveStats(b.stats)]]);
  assert.equal(effective.reduce((n,p)=>n+p.damage,0),100);
  assert.equal(env.legendaryRows([['Sonia',{positions:[{...rows[0],rarity:'rare'}]}]]).length,0);
  const source=env.readHuntState.call({_mapId:'s',player:{name:'Sonia',_procSlots:[{}, {cfg:{key:'dark_staff'}}],
    _bagBoonLegendaries:()=>[{def:{identifier:'ice_robes'}},{def:{identifier:'dark_staff'},wproc:{key:'dark_staff'}}]}});
  assert.equal(source.roster[0].weaponBags[0].position,2);
});
test('zero damage and partial turns persist through the archive without manufacturing hits or double counting',()=>{
  const env=context(),b=env.benchActor('Mage');
  Object.assign(b,{position:3,weapon:'flameblade',weaponCheck:{key:'flameblade',rarity:'legendary'}});
  env.observeWeaponTurn('Mage','flameblade',3,0,4,'other|');
  env.observeWeaponTurn('Mage','flameblade',3,0,4,'s|');
  const source={source:'Capture',archiveSentryOnly:true,sentryRoom:true,stats:b.stats,position:3};
  const compact=env.compactEvidenceRow(source);
  const [empty]=env.legendaryRows([['Mage',compact.stats]]);
  assert.equal(empty.turns,1);assert.equal(empty.denied,1);assert.equal(empty.estimate,null);assert.equal(b.hits,0);
  for(const count of [1,2]){
    env.observeWeaponTurn('Mage','flameblade',3,count,1,'s|');
    env.journalHit({side:'Outgoing',actor:'Mage',role:'mage',companion:3,item:'flameblade',origin:'forced',
      skill:'Weapon · flameblade',amount:count*100,effectiveAmount:count*60});
  }
  const ordinary=env.sentryArchiveRun({...source,sentryRoom:false,damage:300});
  assert.equal(ordinary.damage,0);
  const [p]=env.legendaryRows([['Mage',env.effectiveStats(ordinary.weaponStats)]]);
  assert.equal(p.damage,180);assert.equal(p.estimate,360);assert.equal(p.fired,2);
  assert.equal(env.positionLabel(p),'Companion 3');
  assert.equal(env.compactEvidenceRow(source).position,3);
});
test('same-hunt tiers equalize only order exposure and skip fully denied comparisons',()=>{
  const env=context();
  function results(starved){
    const study=env.makeTierStudy();
    for(let i=1;i<=3;i++)for(const [actor,weapon,position,forced,targets,lost] of
      [['First','white_moon_axe',1,1000,10,0],['Last','flameblade',3,starved?0:500,starved?0:5,starved?10:5]]){
      const damage=forced+100;
      study.add({id:i+'|'+actor,hunt:String(i),started:i*100000,segment:'s'+i,source:'Capture',role:'mage',actor,
        room:'Sentry',size:4,lineup:'First / Last / Other',duration:60000,finished:true,weapon,position,damage,rawDamage:damage,
        stats:{skills:{['proc:'+weapon]:{damage}},positions:[{family:weapon,slot:'recruit',number:position,damage,forced,
          fired:targets?3:0,turns:4,targets,lost,denied:lost?1:0}]}});
    }
    return study.finish().catalog.get(env.tierKey('four','flameblade'));
  }
  const result=results(false);
  assert.equal(result.tier,'S');assert.equal(result.score,1);
  assert.equal(result.recorded.direct,1800);
  assert.equal(result.fieldSamples[0].peerDamage,1100);
  assert.equal(result.fieldSamples[0].peerDiscount,500);
  assert.equal(result.positions['Companion 3'].lost,15);
  const skipped=results(true);
  assert.equal(skipped.tier,undefined);assert.equal(skipped.orderSkipped,3);
});

test('live display keeps zero-damage slots visible and labels missing HP and unknown turns',()=>{
  const env=context();
  function element(){
    return {children:[],style:{},append(child){this.children.push(child)},replaceChildren(){this.children=[]}};
  }
  const root=element(),heading=element();
  Object.assign(env,{document:{createElement:element},$:id=>id==='legendRows'?root:heading,
    setText:(node,value)=>{node.textContent=value}});
  const b=env.benchActor('Late');
  Object.assign(b,{weapon:'oh_san_flameblade_ppp',position:3,weaponCheck:{key:'flameblade',rarity:'legendary'}});
  env.observeWeaponTurn('Late','flameblade',3,0,5,'s|');
  env.observeWeaponTurn('Late','flameblade',3,0,0,'s|');
  const draw=()=>env.drawLegendary([['Late',env.effectiveStats(b.stats)]],60000,true);
  draw();
  const text=node=>[node.textContent,...node.children.map(text)].join(' ');
  assert.match(text(root),/Companion 3/);assert.match(text(root),/0 fired · 1 lost turn/);
  assert.match(text(root),/1 empty at start/);assert.match(text(root),/5 of 5 targets lost/);
  env.journalHit({side:'Outgoing',actor:'Late',role:'mage',companion:3,skill:'Weapon · flameblade',amount:50});
  draw();
  assert.match(text(heading),/— effective/);assert.equal(root.children.length,1);
  assert.equal(env.tierFamily(b.weapon),'flameblade');
});
test('matched weapon swaps separate identical lineups when the companion order changes',()=>{
  const env=context();
  function study(moved){
    const model=env.makeTierStudy();
    for(let i=1;i<=6;i++){
      const reverse=moved&&i>3;
      const weapon=i>3?'flameblade':'white_moon_axe';
      for(const [actor,item,position] of [['Sonia','dark_staff',0],['A',weapon,reverse?3:1],['B','do',2],['C','zibong_staff',reverse?1:3]]){
        model.add({id:i+'|'+actor,hunt:String(i),started:i*100000,segment:'s'+i,source:'Capture',role:actor==='Sonia'?'Player':'mage',actor,
          room:'Sentry',size:4,lineup:'A / B / C',duration:60000,finished:true,weapon:item,position,damage:100,rawDamage:100,
          mana:{ms:60000,cap:10000,capMin:10000,capMax:10000},lfg:6,stats:{skills:{['proc:'+item]:{damage:100}}}});
      }
    }
    return model.finish().catalog.get(env.tierKey('four','flameblade')).scores.length;
  }
  assert.equal(study(false),1);assert.equal(study(true),0);
});

test('Luck amulet uses the owner timer for both damage probes and stops at expiry or unequip',()=>{
  const env=context(),reader=env.createMobDebuffReader(),profile=env.clientProfile(null);
  const player={alive:true,activeEffects:new Map(),_luckyUntil:5000,_vortexFx:new Set(['luck_amulet'])};
  const scene={player,time:{now:4000},_mapId:'s',monsters:[],_troopAllies:[]};
  player.scene=scene;
  const frame=reader.read(scene);
  assert.equal(frame.partyBuffEnds['Lucky break'],5000);
  assert.equal(frame.buffEnds.luck_amulet,5000);
  for(const probe of vm.runInContext('probes.slice(0,2)',env)){
    const code=profile.site(probe).args.split(',').at(-1);
    const actor=profile.code('n','party');
    const read=Function(actor,'tracker','return '+code).bind(player,{_scene:scene},{debuffs:reader});
    assert.equal(read(),5000);
    scene.time.now=5000;
    assert.equal(read(),0);
    scene.time.now=4000;
    player._vortexFx.clear();
    assert.equal(read(),0);
    player._vortexFx.add('luck_amulet');
  }
});

test('Lucky break is a subset across support transfers and survives archive projection',()=>{
  const env=context();
  const hit={side:'Outgoing',actor:'Mage',skill:'Zap',amount:70,luckyBreak:true};
  env.journalHit(hit);
  env.journalHit({...hit,actor:'Poet',skill:'Support',amount:30,support:true});
  env.journalHit({...hit,luckyBreak:false,amount:50});
  const stats=env.journalSummary(),party=env.partyAnalysis(Object.entries(stats));
  assert.equal(party.skills.Zap.damage,120);
  assert.equal(party.skills.Zap.luckyBreakGross,70);
  assert.equal(party.skills.Zap.luckyBreakHits,1);
  assert.equal(party.skills.Support.luckyBreakHits,0);
  assert.equal(env.effectiveStats(stats.Poet).skills.Support.luckyBreakGross,30);
  const summary={};
  Object.assign(env,{$:id=>id==='luckSummary'?summary:{replaceChildren(){}},setText:(n,v)=>n.textContent=v});
  env.drawLegendary(Object.entries(stats),1000,false);
  assert.match(summary.textContent,/1 hit .*100 gross/);
});

test('January weapon effects use the owner, target and clock from the current client',()=>{
  const env=context();
  const sites=env.weaponDebuffSites([
    'o.onSwingLanded?.(this,t,n,a,e)',
    '_runDefProc(e,t){let a=vs.enter(`proc:${e.key}`);try{return e.run(t)}',
    'ice_robes:{label:"Hyun Moo Spite"}),Zf(a,this.fxId,s)}},',
    'faerie_light:{label:"Flare",t.blindedUntil=Math.max(t.blindedUntil??0,a+d6s)}},',
    'midnight_cutlass:{label:"Blood Tragedy",r.tragedyUntil=Math.max(Number(r.tragedyUntil)||0,t+I$)}},',
    'o.venomUntil=Math.max(Number(o.venomUntil)||0,s.venomUntil)'
  ].join(';'));
  const action=kind=>sites.find(s=>s.kind===kind).action;
  assert.match(action('defensive-slot'),/defensiveCast/);
  assert.equal(action('debuff-robes-window'),'tracker.debuffs.bindRobes(s)');
  assert.match(action('debuff-flare'),/a\+d6s/);
  assert.match(action('debuff-tragedy'),/mark\(r,/);
  assert.equal(action('debuff-venom-spread'),'tracker.debuffs.spreadVenom(s,o,t)');
});
