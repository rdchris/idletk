const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const env=vm.createContext({rankWeapon:id=>({label:id})});
for(const script of ['database','loadout-trials','party-comparison']){
  vm.runInContext(readFileSync('IdleTK-Browser-Meter/'+script+'.js','utf8'),env);
}
function result(id,recruit,cave='Dragon 6',mode='Fellowship',relic='bag_staff'){
  const gear={mode,mana:2e6,player:'Sonia',equipped:[['0','staff']],bag:[[relic]],
    recruits:[[recruit,'staff',{}]],build:[[[recruit,'Mage',[],0]]]};
  return {id,trial:{player:'Sonia',key:'old archive key '+id,gear,cave,ended:id,ms:120000,damage:id*2}};
}
function setupGroup(groups,row){
  return groups.get(env.trialSetupKey(row.trial.cave,row.trial.gear));
}
test('recruit and bag-only swaps appear as comparable setups with independent windows',()=>{
  const rows=[1,2,3,4,5,6].map(id=>result(id,'Aria'));
  const otherRecruit=result(7,'Kardov'), otherCave=result(8,'Aria','Dragon 5');
  const otherMode=result(9,'Aria','Dragon 6','Clan hunt');
  const otherBag=result(10,'Aria','Dragon 6','Fellowship','bag_staff_pp');
  rows.push(otherRecruit,otherCave,otherMode,otherBag);
  const groups=env.rollingLoadouts(rows);
  assert.equal(groups.size,4);
  const aria=setupGroup(groups,rows[0]), kardov=setupGroup(groups,otherRecruit), variant=setupGroup(groups,otherBag);
  assert.equal(env.compositionScope(aria),env.compositionScope(kardov));
  assert.equal(env.compositionScope(aria),env.compositionScope(variant));
  assert.notEqual(env.compositionScope(aria),env.compositionScope(setupGroup(groups,otherCave)));
  assert.equal(aria,setupGroup(groups,otherMode));
  assert.deepEqual(Array.from(aria.samples,s=>s.id),[9,6,5,4,3]);
  assert.deepEqual(Array.from(variant.samples,s=>s.id),[10]);
  const original=env.compositionSetupFields(env.compositionRoster(aria.gear));
  const changed=env.compositionSetupFields(env.compositionRoster(variant.gear));
  assert.deepEqual([...original.keys()].filter(k=>original.get(k)!==changed.get(k)),['Active bag']);
  assert.equal(changed.get('Active bag'),'bag_staff_pp');
});
test('composition metrics give each hunt equal weight, count shared room stats once and preserve missing values',()=>{
  const first=result(1,'Aria'), second=result(2,'Aria');
  const groups=env.rollingLoadouts([first,second]);
  const group=setupGroup(groups,first);
  const reads=new Map([[1,env.compositionReadings({ms:60000,rate:0,xp:0,gatheredGold:0},new Map([['one',{kills:3}]]))],
    [2,env.compositionReadings({ms:120000,sentryCap:4e6,rate:400,xp:20,gatheredGold:null},new Map([['two',{kills:8}],['three',{kills:2}]]))]]);
  const scores=env.compositionScores(group,reads);
  assert.equal(scores.count,2);assert.equal(scores.kills,4);assert.equal(scores.rate,200);assert.equal(scores.xp,10);
  assert.equal(scores.gatheredGold,null);assert.equal(scores.standardDps,null);
  assert.equal(scores.sentryDps,scores.mean/60);assert.equal(scores.perMana,1/120);
  reads.delete(2);assert.equal(env.compositionScores(group,reads).kills,null);
});

