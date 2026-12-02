const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const env=vm.createContext({});
for(const script of ['loadout-trials','party-comparison']){
  vm.runInContext(readFileSync('IdleTK-Browser-Meter/'+script+'.js','utf8'),env);
}
function result(id,recruit,cave='Dragon 6',mode='Fellowship'){
  const gear={mode,mana:2e6,recruits:[[recruit,'staff',{}]],build:[[[recruit,'Mage',[],0]]]};
  return {id,trial:{player:'Sonia',key:recruit,conditions:recruit,gear,cave,ended:id,ms:120000,damage:id*2}};
}
test('roster and skill changes can compete while caves, modes and individual sample windows stay separate',()=>{
  const rows=[1,2,3,4,5,6].map(id=>result(id,'Aria'));
  rows.push(result(7,'Kardov'),result(8,'Jabjab','Dragon 5'),result(9,'Issar','Dragon 6','Clan hunt'));
  const groups=env.rollingLoadouts(rows);
  assert.equal(env.compositionScope(groups.get('Aria')),env.compositionScope(groups.get('Kardov')));
  assert.notEqual(env.compositionScope(groups.get('Aria')),env.compositionScope(groups.get('Jabjab')));
  assert.notEqual(env.compositionScope(groups.get('Aria')),env.compositionScope(groups.get('Issar')));
  assert.deepEqual(Array.from(groups.get('Aria').samples,s=>s.id),[6,5,4,3,2]);
});
test('composition metrics give each hunt equal weight, count shared room stats once and preserve missing values',()=>{
  const groups=env.rollingLoadouts([result(1,'Aria'),result(2,'Aria')]);
  const reads=new Map([[1,env.compositionReadings({ms:60000,rate:0,xp:0,gatheredGold:0},new Map([['one',{kills:3}]]))],
    [2,env.compositionReadings({ms:120000,rate:400,xp:20,gatheredGold:null},new Map([['two',{kills:8}],['three',{kills:2}]]))]]);
  const scores=env.compositionScores(groups.get('Aria'),reads);
  assert.equal(scores.count,2);assert.equal(scores.kills,4);assert.equal(scores.rate,200);assert.equal(scores.xp,10);
  assert.equal(scores.gatheredGold,null);assert.equal(scores.standardDps,null);
  assert.equal(scores.sentryDps,scores.mean/60);assert.equal(scores.perMana,scores.sentryDps/2);
  reads.delete(2);assert.equal(env.compositionScores(groups.get('Aria'),reads).kills,null);
});

