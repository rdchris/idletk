const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const env=vm.createContext({});
for(const name of ['database','performance','hunt-insights','wayfare']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),env);
}

function capture(hunt,auto,fields={}){
  const spells=auto?[['wayfare_poet',4,6]]:[];
  return {actor:'Sonia',hunt:String(hunt),started:hunt,source:'Capture',segment:'s'+hunt,
    room:'Dragon room',cave:'Dragon 6',size:4,lfg:6,maxVita:6e6,
    control:JSON.stringify([[],spells,[['Sonia','dark_staff',[]]]]),
    heldControl:JSON.stringify([1e6,1e6,99,[],[],spells]),
    duration:60000,mana:{ms:60000,capMin:9e6,capMax:9e6},
    xp:auto?1100:1500,charmXp:auto?0:500,stats:{wayfare:{auto:auto?1:0,manual:0}},...fields};
}
function compare(rows,closed=rows.map(r=>r.hunt)){
  const data=new Map();
  for(const row of rows)env.addWayfareSample(data,row);
  return env.compareWayfare(data,new Set(closed));
}

test('Wayfare compares independent hunts using charm-free XP and matching setups',()=>{
  const records=[1,2,3].map(hunt=>capture(hunt,false)).concat([4,5,6].map(hunt=>capture(hunt,true)));
  const [match]=compare(records);
  assert.equal(match.gain.pairs,3);
  assert.equal(match.gain.wins,3);
  assert.ok(Math.abs(match.gain.gain-10)<1e-8);
  assert.equal(match.decision,'Enable autocast');
  assert.equal(compare(records,records.slice(0,-1).map(r=>r.hunt))[0].decision,'More matched hunts needed');
  for(const fields of [{cave:'Dragon 5'},{maxVita:5e6},{stats:{wayfare:{auto:1,manual:1}}},{stats:{}}]){
    assert.equal(compare([...records.slice(0,-1),capture(6,true,fields)])[0].gain.pairs,2);
  }
  assert.equal(compare([...records.slice(0,-1),capture(3,true)])[0].gain.pairs,2);
});

test('Wayfare labels earlier settings even when cast counts were unavailable',()=>{
  const earlier=capture(4,true,{control:JSON.stringify([[],[['wayfare_poet',4]],[]]),stats:{}});
  assert.equal(env.wayfareLabel(env.wayfareSetting(earlier)),'Autocast on');
  assert.equal(compare([earlier,capture(1,false)]).length,0);
  assert.equal(env.wayfareSetting({...earlier,control:'invalid'}),null);
});

test('Wayfare keeps autocast off when its matched XP rate wins',()=>{
  const rows=[1,2,3].map(hunt=>capture(hunt,false)).concat([4,5,6].map(hunt=>capture(hunt,true,{xp:900})));
  assert.equal(compare(rows)[0].decision,'Leave autocast off');
});
