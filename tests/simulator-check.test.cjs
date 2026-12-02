const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});
for(const f of ['database','weapon-data','cave-catalog','cave-labels','previous-hunt','performance','role-ratings','tier-model','hunt-simulator','simulator-check','simulator-records'])
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+f+'.js','utf8'),ctx);
const settings=vm.runInContext('({...huntSimDefaults})',ctx);
const kit=['Inferno','Hailstorm','Ju Jak Ascent'],slot={role:'mage',weapon:'spectral_leaf',kit};
function capture(weapon='spectral_leaf'){
  const base={duration:120000,room:'TK000516|',cave:'Dragon 6',size:2,lfg:6,source:'Capture',hunt:'visit',segment:'s',started:1000000,date:1120000,mana:{capMin:settings.mana,capMax:settings.mana,ms:120000},maxVita:settings.vita};
  return [{...base,id:'s|Sonia',role:'Player',actor:'Sonia',huntComplete:true},{...base,id:'s|Test',role:'mage',actor:'Test',kit:kit.join(' / '),weapon,damage:560,supportDamage:60,stats:{skills:{Inferno:{damage:180},'Swing / on-hit':{damage:120},['Weapon · '+weapon]:{damage:200},['Weapon support · '+weapon]:{damage:60}},procs:{}}}];
}
test('every catalog family can be locked and unpriced effects are distinct from zero',()=>{
  const rows=ctx.huntSimCatalog(settings,4,['spectral_leaf','white_moon_axe']);
  const result=ctx.optimizeHunt(rows,[slot]).members[0];
  assert.equal(result.partial,true);assert.equal(result.natural,null);assert.ok(result.total>0);
  assert.equal(ctx.optimizeHunt(rows,[{}]).members[0].weapon,'white_moon_axe');
  assert.equal(ctx.optimizeHunt(rows,[slot,slot]),null);
});
test('post-hunt checks compare modeled direct sources and use only a prior matching forecast',()=>{
  const rows=capture(),key=ctx.simRosterKey([slot]);
  const good={version:1,at:900000,size:2,cave:'Dragon 6',roster:key,settings:{...settings,swingDps:1}};
  const future={...good,at:1100000,settings:{...good.settings,swingDps:99}};
  const g=ctx.checkSimHunt(rows,[future,good]).groups[0];
  assert.equal(g.basis,'Saved forecast');assert.equal(g.priced,false);assert.equal(g.actual,300/120);assert.ok(g.expected>0);
  assert.equal(g.parts.find(p=>p.label==='Swings').expected,ctx.huntKitDamage('mage',kit,good.settings,2).swing);
  for(const f of [future,{...good,roster:'wrong'},{...good,size:9},{...good,settings:{...good.settings,mana:1}}])assert.equal(ctx.checkSimHunt(rows,[f]).groups[0].basis,'Default scenario');
  const priced=ctx.checkSimHunt(capture('white_moon_axe'),[]).groups[0];assert.equal(priced.actual,500/120);
  assert.equal(ctx.checkSimHunt(rows.map(r=>({...r,cave:'Tiger Palace'})),[]).groups.length,0);
  assert.equal(ctx.checkSimHunt(rows.map(r=>({...r,huntComplete:false})),[]).groups.length,0);
  rows[1].damage+=2;assert.equal(ctx.checkSimHunt(rows,[]).skipped,1);
});
test('observed weapon damage and support require matching conditions and use pooled time',()=>{
  const map=new Map(),rows=capture();ctx.collectSimEvidence(rows,map);ctx.collectSimEvidence(rows.map(r=>({...r,hunt:'second',duration:60000,mana:{...r.mana,ms:60000}})),map);
  const key=ctx.simEvidenceKey('mage','spectral_leaf',kit,settings.mana,2,'Dragon 6'),g=map.get(key);
  assert.equal(g.hunts,2);assert.equal(g.direct,400);assert.equal(g.support,120);assert.equal(g.ms,180000);
  assert.equal(map.has(ctx.simEvidenceKey('mage','spectral_leaf',kit,1,2,'Dragon 6')),false);
});

test('HP-capped checks keep the leader and ignore missing HP on unmodeled damage',()=>{
  const rows=capture('white_moon_axe'),[leader,recruit]=rows;
  leader.damage=700;
  const skills=recruit.stats.skills;
  skills.Inferno.effectiveDamage=100;
  skills['Swing / on-hit'].effectiveDamage=40;
  skills['Weapon · white_moon_axe'].effectiveDamage=0;
  const raw=ctx.checkSimHunt(rows,[]).groups[0];
  const capped=ctx.checkSimHunt(rows,[],true).groups[0];
  assert.equal(capped.ms,raw.ms);
  assert.equal(capped.expected,raw.expected);
  assert.equal(capped.actual,140/120);
  assert.equal(capped.parts.find(p=>p.label==='Weapon hits').actual,0);
  delete skills.Inferno.effectiveDamage;
  const missing=ctx.checkSimHunt(rows,[],true);
  assert.equal(missing.groups.length,0);
  assert.equal(missing.skipped,1);
  assert.equal(ctx.checkSimHunt(rows,[]).groups[0].actual,500/120);
});
