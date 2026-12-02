const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
function model() {
  const env = vm.createContext({exactRoomCave:(_,name)=>name, setInterval(){}});
  for (const file of ['database','tier-model','loadout-trials','hunt-capture']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),env);
  }
  return env;
}
function setup() {
  const p = {name:'Sonia',baseClass:'Poet',level:99,ascensionCount:3,baseStats:{maxMana:20,maxHp:40},
    maxMana:200,maxHp:400,equipment:{0:{identifier:'staff',work:{sockets:['white']}},3:{identifier:'shield'}},
    inventory:[{identifier:'apple'},{identifier:'staff_pp',locked:true},{identifier:'ice_robes',locked:true}],
    _bagBoonLegendaries(){return this.inventory.filter(i=>i.locked).map(def=>({def}))}};
  const a={name:'Recruit',classId:'Mage',_isRecruit:true,_kit:[{id:'bolt'},{id:'ice'}]};
  const rec={item:'dagger',trialRecruit:{clan:false,gear:{armor:'robe'}}};
  const scene={player:p,_troopAllies:[a],_autocastState:new Map()};
  return {p,a,rec,scene};
}
function readGear(env, {p,rec,scene}) {
  return env.readHuntState.call(scene,(_,actor)=>actor===p?null:{...rec},null,null,null,env.readTrialGear).trialGear;
}
function archivedGear(recruit='Recruit'){
  return {player:'Sonia',equipped:[['0','staff']],bag:[],recruits:[[recruit,'dagger']]};
}
test('capture matches party and item identities even when unrelated build details are unreadable or change',()=>{
  const env=model(), fixture=setup(), {p,a,rec}=fixture;
  const read=()=>readGear(env,fixture);
  const key=()=>env.trialSetupKey('Dragon 6',read());
  const initial=key();
  assert.ok(initial);
  assert.deepEqual(Array.from(read().bag,([id])=>id),['staff_pp','ice_robes']);

  p.inventory.unshift({identifier:'loot'});
  p.inventory.reverse();
  p.equipment[0].work.sockets=['yellow'];
  p.equipment[3]={identifier:'new_shield'};
  p.level++;
  p.maxMana=undefined;
  p.baseStats=undefined;
  rec.trialRecruit.gear.armor='robes_pp';
  rec.trialRecruit.clan=true;
  a._kit.reverse();
  assert.equal(key(),initial);

  a.name='Different recruit';
  assert.notEqual(key(),initial);
  a.name='Recruit';
  rec.item='dagger_pp';
  assert.notEqual(key(),initial);
  rec.item='dagger';
  p.equipment[0].identifier='staff_pp';
  assert.notEqual(key(),initial);
  p.equipment[0].identifier='staff';
  p.inventory.find(i=>i.identifier==='staff_pp').identifier='staff_p';
  assert.notEqual(key(),initial);
  p.inventory.find(i=>i.identifier==='staff_p').locked=false;
  assert.notEqual(key(),initial);
  p._bagBoonLegendaries=()=>{throw new Error('not yet read')};
  assert.equal(read(),null);
});
test('setup matching keeps each weapon on its wearer and preserves duplicate relics',()=>{
  const env=model(), gear=archivedGear();
  gear.recruits.push(['Another','axe']);
  gear.bag=[['staff_p'],['armor']];
  const key=env.trialSetupKey('Dragon 6',gear);
  assert.equal(key,env.trialSetupKey('Dragon 6',{...gear,recruits:[...gear.recruits].reverse(),bag:[...gear.bag].reverse()}));
  assert.notEqual(key,env.trialSetupKey('Dragon 6',{...gear,recruits:[['Another','dagger'],['Recruit','axe']]}));
  assert.notEqual(key,env.trialSetupKey('Dragon 6',{...gear,bag:[...gear.bag,['armor']]}));
  assert.notEqual(key,env.trialSetupKey('Dragon 5',gear));
  assert.equal(env.trialSetupKey('Dragon 6',{...gear,recruits:[['Recruit','Unknown weapon']]}),null);
});
test('a completed stable hunt matches and its Sentry reading requires a visit strictly past 60 seconds',()=>{
  const env=model(), fixture=setup(), {p}=fixture,gear=readGear(env,fixture);
  const base={name:p.name,trialGear:gear,room:'guard|hall',stamp:1234};
  const frame=(ms,remaining,damage,overrides={},epoch=1)=>env.observeTrialFrame({...base,trialRemaining:remaining,...overrides},
    {title:'Dragon 6',sentry:true},'one',epoch,ms,{ms,damage,effective:damage/2});
  const result=()=>env.trialCheckpoint('one',p.name,true,1000000);
  frame(0,300,0);frame(60000,240,200);
  assert.ok(result().key);
  assert.equal(result().ms,0);
  frame(61000,240,240);
  assert.ok(result().key);
  assert.equal(result().ms,0);
  frame(62000,238,300);frame(64000,236,360);frame(64000,236,360);
  assert.equal(result().ms,64000);assert.equal(result().damage,360);assert.equal(result().effective,180);
  frame(65000,300,400,{},2);frame(126000,239,700,{},2);
  assert.equal(result().ms,125000);assert.equal(result().damage,660);
  assert.equal(env.trialCheckpoint('one',p.name,false,0).key,undefined);
  frame(130000,235,760,{trialGear:{...gear,mana:201}},2);
  assert.ok(result().key);
  frame(132000,233,790,{trialGear:{...gear,bag:[]}},2);
  assert.notEqual(vm.runInContext('liveTrial.current.key',env),env.trialSetupKey('Dragon 6',gear));
  frame(134000,231,820,{},2);
  assert.equal(result().key,undefined);
});
test('the newest five hunts roll across swaps and keep cave, missing values and zero distinct',()=>{
  const env=model();
  const [caveA,caveB]=['Dragon 6','Dragon 5'];
  const gearA=archivedGear('A'), gearB=archivedGear('B');
  const keyA=env.trialSetupKey(caveA,gearA), keyB=env.trialSetupKey(caveA,gearB);
  const hunt=(id,cave,gear,rate)=>({id:String(id),trial:{ended:id,key:'old full build '+id,cave,gear,ms:120000,damage:rate*2,effective:rate}});
  const data=[hunt(1,caveA,gearA,10000),hunt(2,caveA,gearA,0),hunt(3,caveA,gearB,700),
    hunt(4,caveA,gearA,10),hunt(5,caveA,gearA,20),hunt(6,caveA,gearA,30),hunt(7,caveA,gearA,40),
    hunt(8,caveB,gearA,900),hunt(9,caveA,gearB,0)];
  const a=env.rollingLoadouts(data).get(keyA);
  assert.deepEqual(Array.from(a.samples,s=>s.id),['7','6','5','4','2']);
  assert.equal(a.mean,20);assert.equal(a.median,20);assert.equal(a.low,0);assert.equal(a.high,40);
  assert.equal(a.matches,6);
  assert.equal(env.rollingLoadouts(data).get(keyB).matches,2);
  assert.equal(env.rollingLoadouts(data,true).get(keyA).mean,10);
  data.push({...hunt(10,caveA,gearA,100),excluded:true});
  data.push({id:'incomplete',trial:{player:'Sonia',ended:11}});
  const short=hunt(12,caveA,gearA,0);
  short.trial.ms=0;
  data.push(short);
  const updated=env.rollingLoadouts(data).get(keyA);
  assert.equal(updated.matches,7);
  assert.deepEqual(Array.from(updated.samples,s=>s.id),['12','7','6','5','4']);
  assert.equal(updated.samples[0].rate,null);
  assert.equal(updated.mean,undefined);
});

test('the matching count turns fresh only above five with the full window in the past 24 hours',()=>{
  const env=model(), now=2*86400000;
  const gear=archivedGear(),cave='Dragon 6',key=env.trialSetupKey(cave,gear);
  const hunts=Array.from({length:7},(_,i)=>({id:String(i),trial:{key,gear,cave,ended:now-i*60000}}));
  hunts[6].trial.ended=now-2*86400000+1;
  const group=count=>env.rollingLoadouts(hunts.slice(0,count),false,now).get(key);
  assert.equal(env.loadoutSampleTone(null,now),'low');
  assert.equal(env.loadoutSampleTone(group(4),now),'low');
  assert.equal(env.loadoutSampleTone(group(5),now),'aged');
  assert.equal(env.loadoutSampleTone(group(7),now),'fresh');
  assert.equal(env.loadoutSampleTone(group(7),now+86400000),'aged');
});


test('a legacy hunt without a stored key can be recovered from stable archived rosters and exact relics',async()=>{
  const env=model(), gear=archivedGear(), cave='Dragon 6';
  gear.bag=[['staff_pp']];
  const existing={id:'saved',trial:{gear,cave,ended:100,key:'old key',ms:120000,damage:1000,effective:400}};
  const missing={id:'legacy',revision:'legacy-1',trial:{player:'Sonia',ended:200}};
  const newMixed={id:'mixed',trial:{player:'Sonia',ended:300,setupVersion:1}};
  const raw=[existing,missing,newMixed];
  const control=JSON.stringify([['staff_pp'],[],[['Sonia','staff'],['Recruit','dagger']]]);
  const base={player:'Sonia',source:'Capture',cave,room:'sentry',lineup:'Recruit',size:2,
    duration:120000,offsetMs:0,segment:'one',sentryRoom:true,damage:1000,effectiveDamage:400};
  const player={...base,actor:'Sonia',weapon:'staff',control,heldControl:'[40,20,99,[],["staff_pp"],[]]',bagReading:'["staff_pp"]'};
  const recruit={...base,actor:'Recruit',weapon:'dagger'};
  const extra={segment:'two',offsetMs:120000,huntComplete:true};
  const evidence=[player,recruit,{...player,...extra},{...recruit,...extra}];
  env.transact=async (_,__,read)=>{const request={result:structuredClone(raw)};read({getAll:()=>request});request.onsuccess()};
  let reads=0;
  env.visitCompactEvidenceHunts=async (visit,{ids})=>{
    reads++;
    assert.deepEqual([...ids],[missing.id]);
    visit(evidence,missing);
  };
  const key=env.trialSetupKey(cave,gear);
  const group=(await env.readRollingLoadouts()).get(key);
  assert.deepEqual(Array.from(group.samples,s=>s.id),['legacy','saved']);
  assert.equal(group.samples[0].rate,1000);
  assert.equal((await env.readRollingLoadouts(true)).get(key).samples[0].rate,400);
  assert.equal(reads,1);
  assert.equal(env.recoverArchivedTrial([player,recruit],200),null);
  const missingHeld=JSON.stringify([['staff_pp'],[],[['Sonia',null],['Recruit','dagger']]]);
  assert.equal(env.recoverArchivedTrial([{...player,...extra,control:missingHeld,weapon:'Unknown weapon'},{...recruit,...extra}],200),null);
  assert.equal(env.recoverArchivedTrial([player,recruit,{...player,...extra},{...recruit,...extra,weapon:'axe'}],200),null);
  assert.equal(env.recoverArchivedTrial([{...player,...extra,heldControl:'[40,20,99,[],["staff"],[]]'},
    {...recruit,...extra}],200),null);
});
