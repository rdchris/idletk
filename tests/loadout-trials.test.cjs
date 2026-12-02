const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
function model() {
  const env = vm.createContext({exactRoomCave:(_,name)=>name, setInterval(){}});
  for (const file of ['loadout-trials','hunt-capture']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),env);
  }
  return env;
}
function setup() {
  const p = {name:'Sonia',baseClass:'Poet',level:99,ascensionCount:3,baseStats:{maxMana:20,maxHp:40},
    maxMana:200,maxHp:400,equipment:{0:{identifier:'staff',work:{sockets:['white']}},3:{identifier:'shield'}},
    inventory:[{identifier:'apple'},{identifier:'sword'},{identifier:'staff_pp',locked:true}],
    _bagBoonLegendaries(){return this.inventory.filter(i=>i.identifier!=='apple').slice(0,1)}};
  const a={name:'Recruit',classId:'Mage',_kit:[{id:'bolt'},{id:'ice'}]};
  const rec={name:a.name,weaponCheck:{item:'dagger',trialRecruit:{clan:false,gear:{armor:'robe'}}}};
  return {p,a,rec,scene:{player:p,_autocastState:new Map()}};
}
test('exact setup identifies active bag editions, sockets, recruit gear, ordered skills and mode',()=>{
  const env=model(), {p,a,rec,scene}=setup();
  const read=()=>env.readTrialGear(scene,[p,a],[{},rec],[],[]);
  const key=()=>env.trialKey(read());
  const initial=key();
  assert.equal(read().bag[0][0],'staff_pp');
  p.inventory.unshift({identifier:'loot'});
  assert.equal(key(),initial);
  p.equipment[0].work.sockets=['yellow'];assert.notEqual(key(),initial);
  p.equipment[0].work.sockets=['white'];assert.equal(key(),initial);
  rec.weaponCheck.trialRecruit.gear.armor='robes_pp';assert.notEqual(key(),initial);
  rec.weaponCheck.trialRecruit.gear.armor='robe';a._kit.reverse();assert.notEqual(key(),initial);
  a._kit.reverse();rec.weaponCheck.trialRecruit.clan=true;assert.equal(read().mode,'Clan hunt');
  assert.equal(env.trialKey({a:2,b:3}),env.trialKey({b:3,a:2}));
  assert.equal(env.readTrialGear(scene,[p,a],[{},{}],[],[]),null);
});
test('only a completed stable hunt with a live reading strictly past 60 seconds counts once',()=>{
  const env=model(), {p,a,rec,scene}=setup(),gear=env.readTrialGear(scene,[p,a],[{},rec],[],[]);
  const base={name:p.name,trialGear:gear,room:'guard|hall',stamp:1234};
  const frame=(ms,remaining,damage,overrides={},epoch=1)=>env.observeTrialFrame({...base,trialRemaining:remaining,...overrides},
    {title:'Dragon 6',sentry:true},'one',epoch,ms,{ms,damage,effective:damage/2});
  const result=()=>env.trialCheckpoint('one',p.name,true,1000000);
  frame(0,300,0);frame(60000,240,200);
  assert.equal(result().key,undefined);
  frame(61000,240,240);
  assert.equal(result().key,undefined);
  frame(62000,238,300);frame(64000,236,360);frame(64000,236,360);
  assert.equal(result().ms,64000);assert.equal(result().damage,360);assert.equal(result().effective,180);
  frame(65000,300,400,{},2);frame(126000,239,700,{},2);
  assert.equal(result().ms,125000);assert.equal(result().damage,660);
  assert.equal(env.trialCheckpoint('one',p.name,false,0).key,undefined);
  frame(130000,235,760,{trialGear:{...gear,mana:201}},2);
  frame(132000,233,790,{},2);assert.equal(result().key,undefined);
});
test('last five matching hunts roll across swaps and keep player, streak, missing values and zero distinct',()=>{
  const env=model();
  const hunt=(id,key,rate,player='Sonia')=>({id:String(id),trial:{ended:id,key,player,ms:120000,damage:rate*2,effective:rate}});
  const data=[hunt(1,'A',10000),hunt(2,'A',0),hunt(3,'B',700),hunt(4,'A',10),hunt(5,'A',20),
    hunt(6,'A',30),hunt(7,'A',40),hunt(8,'B',900),hunt(9,'C',0,'Other')];
  const index=env.rollingLoadouts(data);
  const a=index.groups.get('A');
  assert.deepEqual(Array.from(a.samples,s=>s.id),['7','6','5','4','2']);
  assert.equal(a.mean,20);assert.equal(a.median,20);assert.equal(a.low,0);assert.equal(a.high,40);
  assert.equal(a.matches,6);assert.equal(index.latest.get('Sonia').streak,1);
  data.push(hunt(10,'A',50));data.push(hunt(11,'A',60));
  assert.equal(env.rollingLoadouts(data).latest.get('Sonia').streak,2);
  data.at(-1).trial.effective=null;
  const capped=env.rollingLoadouts(data,true).groups.get('A');
  assert.equal(capped.mean,undefined);assert.equal(capped.measured,4);
  data.push({...hunt(12,'A',100),excluded:true});
  assert.equal(env.rollingLoadouts(data).latest.get('Sonia').streak,0);
  assert.equal(env.rollingLoadouts(data).groups.get('A').matches,8);
});

