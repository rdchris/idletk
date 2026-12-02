const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});
function load(file,stop){
  const source=fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8');
  vm.runInContext(stop?source.slice(0,source.indexOf(stop)):source,ctx);
}
for(const f of ['database','weapon-data','role-ratings','tier-model','cave-catalog','cave-labels','performance','previous-hunt','hunt-simulator','simulator-records'])load(f);
if(fs.existsSync('IdleTK-Browser-Meter/hunt-summary.js'))load('hunt-summary');
else load('hunt-search','function matches');
const defaults=vm.runInContext('({...huntSimDefaults})',ctx);
function catalog(overrides={},size=4){return ctx.huntSimCatalog({...defaults,...overrides},size)}
test('all legal kits, unique weapon families, zero targets and forced area applied once',()=>{
  const rows=catalog();assert.equal(rows.length,512);
  for(const role of ['mage','poet','rogue','warrior'])assert.equal(ctx.simulatedKits(role).length,8);
  assert.equal(ctx.orderedHuntKit('mage','Hailstorm / Inferno / Ju Jak Ascent').join(','),'Inferno,Hailstorm,Ju Jak Ascent');
  assert.equal(ctx.orderedHuntKit('mage','Hailstorm / Inferno'),null);
  assert.ok(catalog({targets:0,forcedTargets:0}).every(row=>row.total===0));
  const destiny=catalog({seconds:48,forceSec:24,targets:15,forcedTargets:4}).find(r=>r.weapon==='destiny_spear');
  assert.equal(destiny.forced,2*defaults.mana*.75*4/48);
  const cases=catalog({seconds:48,forceSec:24,targets:15,forcedTargets:4,vita:60e6});
  assert.equal(cases.find(row=>row.weapon==='destiny_spear').forced,2*60e6*.3*4/48);
  assert.equal(cases.find(row=>row.weapon==='white_moon_axe').forced,2*defaults.mana*2.5*4/48);
  const staff=ctx.huntSimCatalog(defaults,4,['corrupted_staff'])[0];
  assert.equal(staff.natural+staff.forced,0);
  assert.equal(catalog({forceSec:0}).find(r=>r.weapon==='white_moon_axe').forced,0);
  const counts=ctx.huntProcCounts({chance:0,icdMs:60000},1,5,12);
  assert.equal(counts.natural,0);assert.equal(counts.forced,2);
  assert.equal(ctx.huntProcCounts({chance:1,icdMs:3000},1,0,7).natural,3);
});
test('assignment finds a global optimum even if a free slot would take the locked weapon',()=>{
  const sample=[{role:'mage',kit:['A'],weapon:'axe',total:12},{role:'mage',kit:['A'],weapon:'staff',total:10},{role:'poet',kit:['B'],weapon:'axe',total:11}];
  const r=ctx.optimizeHunt(sample,[{},{role:'poet'}]);
  assert.equal(r.score,21);assert.equal(r.members[0].weapon,'staff');
  assert.equal(ctx.optimizeHunt(sample,[{weapon:'axe'},{weapon:'axe'}]),null);
  const rows=catalog();for(const n of [3,8,9]){
    const result=ctx.optimizeHunt(rows,Array.from({length:n},()=>({})));
    assert.equal(result.members.length,n);assert.equal(new Set(result.members.map(r=>r.weapon)).size,n);
  }
});
test('skill locks, uptime and room assumptions affect the answer',()=>{
  const settings={...defaults,nearby:1,cardinal:1};
  const mage=ctx.simulatedKits('mage').find(k=>k.includes('Inferno')&&k.includes('Hailstorm')&&k.includes('Ju Jak Ascent'));
  const dense=ctx.huntKitDamage('mage',mage,{...settings,nearby:12},4);
  const sparse=ctx.huntKitDamage('mage',mage,settings,4);
  assert.ok(dense.skill>sparse.skill);
  assert.ok(ctx.huntKitDamage('mage',mage,{...settings,mana:100,vita:1e6},9).skill>ctx.huntKitDamage('mage',mage,{...settings,mana:100,vita:1e6},4).skill);
  const lock={role:'mage',weapon:'winter_scepter',kit:mage};
  const fixed=ctx.optimizeHunt(catalog(),[lock]).members[0];assert.equal(fixed.kit.join(','),mage.join(','));
  const trials=ctx.huntSwapTrials(catalog(),[{...lock,actor:'S',weaponSupport:123},{role:'mage',weapon:'white_moon_axe',kit:mage}]);
  assert.ok(trials.filter(t=>t.actor==='S').every(t=>t.after.weapon!=='white_moon_axe'));
  assert.ok(trials.some(t=>t.kind==='Weapon'&&t.support===123));
  assert.ok(trials.every(t=>t.gain>0));
});
function rows(ms=60000){
 const names=['Sonia','B','C','D'],items=['winter_scepter','white_moon_axe','destiny_spear','winter_scepter'];
 return names.map((actor,i)=>({actor,id:'s|'+actor,segment:'s',hunt:'h',source:'Capture',date:100000,started:100,
  room:'TK060255|',cave:'Dragon 6',duration:ms,role:i?'mage':'Player',weapon:items[i],kit:i?'Inferno / Hailstorm / Ju Jak Ascent':'',
  lineup:'B / C / D',size:4,lfg:6,huntComplete:i===0,damage:ms*(i+1),supportDamage:0,stats:{skills:{}},
  mana:{ms,capMin:1e7,capMax:1e7,mean:1e7},maxVita:8e6}));
}
test('record pool enforces cave, mode, completion, palace and minimum time, and keeps loadout phases separate',()=>{
  const a=rows(),b=rows(120000).map(r=>({...r,segment:'b',id:'b|'+r.actor,weapon:r.role==='Player'?'dark_staff':r.weapon}));
  const record=ctx.huntSimRecord([...a,...b]);
  assert.equal(record.dps,10000);assert.equal(record.ms,180000);assert.equal(record.loadouts.length,2);
  assert.equal(record.loadouts[0].ms,120000);assert.equal(record.loadouts[0].members.length,3);
  assert.equal(ctx.huntSimRecord([...a,{...a[0],palace:true}]),null);
  assert.equal(ctx.huntSimRecord(rows(59999)),null);
  assert.equal(ctx.huntSimRecord(a.map(r=>({...r,huntComplete:false}))),null);
  assert.equal(ctx.huntSimRecord([...a,...b.map(r=>({...r,cave:'Tiger 6'}))]),null);
  assert.equal(ctx.huntSimRecord(a.map(r=>({...r,weapon:'Unknown weapon'}))).loadouts.length,0);
});

