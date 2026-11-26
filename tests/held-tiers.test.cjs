const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({readableItem:id=>id});
for(const name of ['database','weapon-data','tier-catalog','held-model','role-ratings','tier-model'])
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),ctx);
const evaluate=code=>vm.runInContext(code,ctx);
test('held suggestions compare both pools and price the off-hand against the reference',()=>{
  assert.equal(evaluate("heldProjection('dark_staff').delta"),0);
  assert.equal(evaluate("heldProjection('destiny_spear').mana"),8279534);
  assert.equal(evaluate("heldProjection('zibong_blade').mana"),8869159);
  assert.ok(evaluate("heldProjection('zibong_blade').poolDelta < 0"));
  assert.ok(evaluate("heldProjection('winter_scepter',heldDefaults,{mana:10e6,vita:7e6}).poolDelta > 0"));
  assert.ok(evaluate("heldProjection('baekhos_fang',{...heldDefaults,fangHits:0}).delta < heldProjection('baekhos_fang').delta"));
  assert.ok(evaluate("tierCatalog.Weapon.every(([id])=>Number.isFinite(heldProjection(id).delta))"));
  assert.equal(evaluate("heldVerdict('crystal_staff').grade"),null);
});
test('manual grades persist independently by role and do not change AI grades',()=>{
  const code=fs.readFileSync('IdleTK-Browser-Meter/tiers.js','utf8');
  const storage=new Map();ctx.localStorage={getItem:key=>storage.get(key),setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)};
  ctx.document={createElement:()=>({append(){},add(){}})};ctx.Option=class {};
  vm.runInContext(code.slice(code.indexOf('const manualPrefix'),code.indexOf('function editHeldPools')),ctx);
  ctx.printTierList=()=>{};
  const details={append(label){this.label=label}};
  ctx.document.createElement=()=>({add(){},append(child){this.child=child}});
  const entry={kind:'Weapon',id:'baekhos_fang',role:'held'};
  evaluate('editManualGrade')(details,entry);
  const select=details.label.child;select.value='D';select.onchange();
  assert.equal(evaluate('manualGrade')(entry),'D');
  assert.equal(evaluate('manualGrade')({...entry,role:'raid'}),undefined);
  assert.equal(evaluate("heldVerdict('baekhos_fang').grade"),'A');
  select.value='';select.onchange();assert.equal(evaluate('manualGrade')(entry),undefined);
});
test('matched held swaps include changes in pools for otherwise matching builds',()=>{
  ctx.stableMana=r=>r.mana.capMax;
  const model=evaluate('makeTierStudy')({});
  for(const [weapon,cap,damage] of [['zibong_blade',8e6,900],['dark_staff',9e6,1200]]){
    for(let i=0;i<3;i++){
      const hunt=weapon+i,shared={hunt,room:'sentry',segment:hunt,source:'Capture',finished:true,lfg:6,size:2,
        duration:60000,date:1,lineup:'Ally',kit:'',mana:{capMax:cap},heldControl:'fixed equipment'};
      model.add({...shared,id:hunt+'|Sonia',role:'Player',actor:'Sonia',weapon,damage,supportDamage:100,stats:{skills:{['proc:'+weapon]:{damage:damage-100},['Weapon support · '+weapon]:{damage:100}}}});
      model.add({...shared,id:hunt+'|Ally',role:'mage',actor:'Ally',weapon:'winter_scepter',damage:100});
    }
  }
  const result=model.finish().catalog.get('["held","zibong_blade"]');
  assert.equal(result.scores.length,1);
  assert.equal(result.scores[0].v.cap,8e6);assert.equal(result.scores[0].peer.cap,9e6);
  assert.equal(result.tier,'B');
});
test('mechanics alone never confirm a weapon and legacy weapon credit can be recovered',()=>{
  const entry=evaluate("makeTierStudy().finish().catalog.get(tierKey('raid','winter_scepter'))");
  assert.equal(entry.prior.grade,'S');assert.equal(entry.tier,undefined);
  const row={damage:1000,stats:{skills:{
    'proc:winter_scepter':{damage:100},'Weapon support · winter scepter':{damage:300},
    'Skill support · Scourge':{damage:200},zap:{damage:400}},procs:{natural:{damage:100}}}};
  assert.equal(evaluate('weaponCredit')(row,'winter_scepter').direct,100);
  assert.equal(evaluate('weaponCredit')(row,'winter_scepter').support,300);
  assert.equal(evaluate('weaponCredit')({...row,damage:1100},'winter_scepter'),null);
});
