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
