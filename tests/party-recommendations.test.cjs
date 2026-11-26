const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({});
for(const script of ['database','performance','hunt-insights','weapon-data','role-ratings','tier-model','party-plans']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+script+'.js','utf8'),ctx);
}
function rows(n,{size=4,weapon='sword',actor='Amy',damage=6000,room='Cave',duration=60000,tester='Tester',testDamage=10}={}){
  const names=['Sonia',actor,'Bob',...Array.from({length:size-4},(_,i)=>'Recruit'+i),tester];
  const shared={hunt:'hunt'+n,segment:'segment'+n,source:'Capture',size,room,lineup:names.slice(1).sort().join(' / '),duration,
    lfg:6,mana:{ms:duration,capMin:1e6,capMax:1e6},date:n*1e6,started:n*1e6-duration};
  return names.map((name,i)=>({...shared,actor:name,id:shared.segment+'|'+name,role:i?'mage':'Player',
    huntComplete:i===0,weapon:i===0?'sword':i===1?weapon:'weapon_'+i,
    kit:'Kit',damage:i===1?damage:name===tester?testDamage:6000,supportDamage:i===1?damage/2:0}));
}
function study(hunts){
  return ctx.rankPartyHunts(hunts.map(r=>ctx.summarizePartyHunt(r)).filter(Boolean));
}
test('only complete, identified, legal parties qualify and the Poet may share a recruit weapon',()=>{
  assert.ok(ctx.summarizePartyHunt(rows(1)));
  for(const group of [rows(1,{duration:59999}),rows(1).slice(0,-1),rows(1).map(r=>({...r,huntComplete:false})),
    rows(1).map(r=>r.actor==='Bob'?{...r,weapon:'sa_san_sword_pp'}:r),
    rows(1).map(r=>r.actor==='Amy'?{...r,weapon:'Unknown weapon'}:r)]){
    assert.equal(ctx.summarizePartyHunt(group),null);
  }
});
test('a minority palace segment excludes the whole hunt by cave, name or legacy map ID',()=>{
  for(const metadata of [{cave:'Tiger’s Palace'},{room:'tiger_palace|Sentry'},{room:'TK000230|'},
    {room:'TK100000|TK000225'},{roomName:'Earth Palace'},{cave:'tiger_steps'}]){
    const group=rows(1);Object.assign(group.at(-1),metadata);assert.equal(ctx.summarizePartyHunt(group),null);
  }
  assert.equal(ctx.isPalaceRun({cave:'tiger',roomName:'Tiger Clan Hall'}),false);
  assert.equal(ctx.isPalaceRun({roomName:'Kugnae Palace Store Room'}),false);
});
test('independent hunts trigger one evidence-backed weapon change and total damage counts support exactly once',()=>{
  const baseline=[1,2,3].map(n=>rows(n)),newWeapon={weapon:'axe',damage:18000};
  const group=[...baseline,...[4,5].map(n=>rows(n,newWeapon))];
  assert.equal(study(group).decisions.size,0);
  assert.equal(study([...group,rows(6,{...newWeapon,room:'Sea Palace'})]).decisions.size,0);
  const result=study([...group,rows(6,newWeapon),rows(7,newWeapon)]);
  assert.equal(result.decisions.size,1);
  const [decision]=result.decisions.get('hunt6');
  assert.equal(decision.proof.pairs,3);assert.match(decision.changes[0],/Amy.*sword to axe/);
  assert.equal(result.formats.get(4).current.rates[0],(18000+12000+10)/60);
  assert.equal(study([...baseline,...[4,5,6].map(n=>rows(n,{...newWeapon,room:'Other cave'}))]).decisions.size,0);
  assert.equal(study([...baseline,...[4,5,6].map(n=>rows(n,{...newWeapon,damage:6100}))]).decisions.size,0);
});
test('separate raid sizes keep one test slot open and test-slot rotation creates no change alert',()=>{
  for(const size of [9,10]){
    const rotations=['First','Second','Third','Fourth'].map((tester,i)=>rows(i+1,{size,tester}));
    const result=study(rotations),plan=result.formats.get(size).current;
    assert.equal(plan.members.length,size-1);assert.equal(plan.hunts,4);
    assert.ok(plan.members.every(m=>!['First','Second','Third','Fourth'].includes(m.actor)));
    assert.equal(result.decisions.size,0);assert.equal(result.formats.get(size===10?9:10).current,null);
    const baseline=[1,2,3].map(n=>rows(n,{size}));
    const swapped=[4,5,6].map(n=>rows(n,{size,actor:'New recruit',damage:24000}));
    const [decision]=study([...baseline,...swapped]).decisions.get('hunt6');
    assert.match(decision.changes[0],/Replace Amy.*New recruit/);
    assert.equal(study([...baseline,...swapped.map(rs=>rs.map(r=>({...r,lineup:r.lineup.replace('Tester','Other'),actor:r.actor==='Tester'?'Other':r.actor}))) ]).decisions.size,0);
  }
});
