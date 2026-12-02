const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({readableItem:id=>id});
for(const name of ['database','weapon-data','tier-catalog','held-model','role-ratings','tier-model','poet-dps','recruit-dps'])
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+name+'.js','utf8'),ctx);
const evaluate=code=>vm.runInContext(code,ctx);
test('held suggestions compare both pools and price the off-hand against the reference',()=>{
  assert.equal(evaluate("heldProjection('dark_staff').delta"),0);
  assert.equal(evaluate("heldProjection('destiny_spear').mana"),Math.round((9403303-499200*1.05)/1.05-10400+1000));
  assert.equal(evaluate("heldProjection('zibong_blade').mana"),9403303-499200*1.05);
  assert.ok(evaluate("heldProjection('zibong_blade').poolDelta < 0"));
  assert.ok(evaluate("heldProjection('winter_scepter',heldDefaults,{mana:10e6,vita:7e6}).poolDelta > 0"));
  assert.ok(evaluate("heldProjection('baekhos_fang',{...heldDefaults,fangHits:0}).delta < heldProjection('baekhos_fang').delta"));
  assert.ok(evaluate("tierCatalog.Weapon.every(([id])=>Number.isFinite(heldProjection(id).delta))"));
  assert.equal(evaluate("heldVerdict('life_lance').grade"),null);
});
test('held tiers count the incremental party damage from armor break once, including curse-only weapons',()=>{
  const settings=evaluate('({...heldDefaults,otherDps:120e6})');
  const winter=ctx.heldProjection('winter_scepter',settings);
  assert.equal(winter.delta,winter.poolDelta+winter.procDps+winter.debuffDps-winter.baselineProc);
  assert.equal(ctx.tierLabel(winter.score-winter.debuffDps/(settings.otherDps+winter.baselineProc)),'A');
  assert.equal(ctx.heldVerdict('winter_scepter',settings).grade,'S');
  assert.ok(ctx.heldProjection('corrupted_staff').debuffDps>0);
  for(const id of ['crystal_staff','corrupted_blade','forsaken_blade']){
    const p=ctx.heldProjection(id);
    assert.ok(p.debuffDps>0);assert.equal(p.procDps,0);assert.equal(p.incomplete,false);
  }
  assert.equal(evaluate("heldProjection('winter_scepter',{...heldDefaults,targets:0}).debuffDps"),0);
  assert.equal(evaluate("heldProjection('winter_scepter',{...heldDefaults,otherDps:0}).debuffDps"),0);
  assert.equal(ctx.heldProjection('white_moon_axe').debuffDps,0);
  assert.ok(ctx.heldProjection('midnight_sword').debuffDps>0);
  assert.ok(ctx.poetDpsFor('midnight_sword','bag').unavailable);
  const four=evaluate("heldProjection('winter_scepter',{...heldDefaults,group:'four'})");
  assert.ok(four.debuffDps>0&&four.debuffDps<winter.debuffDps);
  const lower=ctx.poetDpsFor('enchanted_winter_scepter','bag'),higher=ctx.poetDpsFor('sa_san_winter_scepter_ppp','bag');
  assert.ok(higher.support>0);assert.equal(lower.support,higher.support);
  const context={targets:20,armorSensitiveDps:1e6,defenses:.47};
  assert.equal(ctx.tierArmorDps('winter_scepter',context,0,3),0);
  const expected=1e6*(.08/.47)*(1-Math.exp(-4/21))*.72;
  assert.ok(Math.abs(ctx.tierArmorDps('winter_scepter',context,1/21,1)-expected)<1e-8);
});
test('the weapon tier selector defaults to Recommended and also offers Tested and Theory',()=>{
  const html=fs.readFileSync('IdleTK-Browser-Meter/archive.html','utf8');
  const selector=html.match(/<select id="tierSource">([\s\S]*?)<\/select>/)[1];
  assert.match(selector, /value="recommended" selected/);
  assert.deepEqual([...selector.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map(m=>m.slice(1)),[['recommended','Recommended'],['confirmed','Tested'],['theory','Theory']]);
  assert.match(html,/<script src="poet-dps\.js"><\/script><script src="recruit-dps\.js"><\/script><script src="tiers\.js"><\/script>/);
});
test('held grades price only the additional damage enabled by a weapon buff',()=>{
  const base=evaluate('({...heldDefaults})');
  for(const id of ['wisdom_of_the_ages','spectral_leaf','do']){
    const full=ctx.heldProjection(id,base),none=ctx.heldProjection(id,{...base,buffRealized:0});
    assert.ok(full.buffDps>0);assert.equal(none.buffDps,0);assert.equal(full.incomplete,false);
    assert.equal(full.procDps,none.procDps);
    assert.ok(Math.abs(full.contribution-none.contribution-full.buffDps)<1e-6);
    assert.ok(Math.abs(full.delta-none.delta-full.buffDps)<1e-6);
    assert.equal(ctx.heldProjection(id,{...base,buffRealized:50}).buffDps,full.buffDps/2);
    assert.equal(ctx.heldProjection(id,{...base,targets:0}).buffDps,0);
  }
  const leaf=ctx.heldProjection('spectral_leaf',base),group=ctx.heldProjection('spectral_leaf',{...base,group:'four'});
  assert.equal(leaf.procDps,1.8*leaf.mana/17);
  assert.ok(Math.abs(group.buffDps-9*.25*group.mana*2.28/17)<1e-6);
  assert.ok(Math.abs(leaf.buffDps-3*group.buffDps)<1e-6);
  assert.equal(ctx.heldProjection('legendary_season_spectral',base).buffDps,leaf.buffDps);
  assert.equal(ctx.heldVerdict('do',base).grade,'S');
  assert.equal(ctx.heldVerdict('do',{...base,buffRealized:0}).grade,'A');
  assert.equal(ctx.heldProjection('swift_sword',base).buffDps,0);
  assert.equal(ctx.heldProjection('winter_scepter',base).buffDps,0);
  const context={spellDps:1000,targets:2};
  assert.equal(ctx.tierBuffDps('wisdom_of_the_ages',context,0),0);
  assert.equal(ctx.tierBuffDps('wisdom_of_the_ages',context,1),100);
  assert.ok(ctx.poetDpsFor('wisdom_of_the_ages','bag').support>0);
  assert.equal(ctx.recruitDpsFor('wisdom_of_the_ages').support,2025000);
});
test('the same catalog covers held swaps, Restless Relic and recruit weapon effects',()=>{
  assert.ok(evaluate(`tierCatalog.Weapon.every(([id])=>{
    const held=poetDpsFor(id,'held'),bag=poetDpsFor(id,'bag');
    return held.total===held.natural+held.overcharge+held.support+held.gearDps &&
      (bag.unavailable||bag.total===bag.natural+bag.overcharge+bag.support);
  })`));
  assert.equal(evaluate("poetDpsFor('sa_san_dark_staff_ppp','held').delta"),0);
  assert.equal(evaluate("Math.round(poetDpsFor('destiny_spear','bag').total)"),11349503);
  assert.equal(evaluate("Math.round(poetDpsFor('destiny_spear','bag').effective)"),10681877);
  assert.equal(evaluate("poetDpsFor('sevenleaf_sword','held').flatMana"),921600);
  assert.ok(evaluate("poetDpsFor('white_moon_axe','held').delta > 0"));
  assert.ok(evaluate("poetDpsFor('white_sword','bag').unavailable"));
  assert.equal(evaluate("poetDpsFor('legendary_season_lance','held').delta"),null);
  assert.ok(evaluate("poetDpsFor('cursed_staff','bag').overcharge > 0"));
  assert.ok(evaluate("poetDpsFor('wisdom_of_the_ages','bag').natural > 0 && poetDpsFor('wisdom_of_the_ages','bag').support > 0"));
  assert.equal(evaluate("poetDpsFor('wisdom_of_the_ages','bag').overcharge"),0);
  assert.ok(evaluate("poetDpsFor('legendary_season_spectral','held').natural > 0 && recruitDpsFor('legendary_season_spectral').natural === 0"));
});
test('the equipped staff counts its full mana card on Sonia once, even when it is the swap reference',()=>{
  const held=ctx.poetDpsFor('dark_staff','held'),less=ctx.poetDpsFor('sa_san_dark_staff_pp','held');
  assert.equal(held.flatMana,499200);
  assert.equal(held.delta,0);
  assert.ok(Math.abs(held.soniaManaDps-499200*1.05**2*2.28*(.83/1.2+1.45/20))<1e-6);
  assert.equal(held.gearDps,held.soniaManaDps+held.otherPoolDps);
  assert.ok(held.total>held.natural+held.overcharge);
  assert.equal(less.flatMana,432640);
  assert.ok(less.soniaManaDps<held.soniaManaDps);
  assert.ok(less.mana<held.mana);
  assert.ok(ctx.poetDpsFor('charm','held').total>0);
  assert.equal(ctx.poetDpsFor('dark_staff','bag').gearDps,undefined);
  const ref={mana:10e6,vita:30e6},pools={mana:9e6,vita:30e6,emptyMana:8e6,emptyVita:30e6};
  const raid=ctx.heldGearDamage(pools,ref,100e6,{group:'raid',manaShare:80,vitaShare:10});
  assert.ok(raid.soniaManaDps>0);assert.equal(raid.otherPoolDps,0);
  const zero=ctx.heldGearDamage(pools,ref,100e6,{group:'raid',manaShare:0,vitaShare:0});
  assert.equal(zero.gearDps,0);
  assert.equal(evaluate("heldProjection('dark_staff',{...heldDefaults,targets:0}).contribution"),0);
});
test('the recruit reference covers catalog editions and preserves the DPS breakdown',()=>{
  assert.ok(evaluate("tierCatalog.Weapon.every(([id])=>recruitDpsFor(id))"));
  assert.ok(evaluate('Object.keys(recruitDpsByFamily).length === 47'));
  for(const staff of ['cursed_staff','corrupted_staff']){
    assert.equal(ctx.recruitDpsFor(staff).total,0);
    assert.equal(ctx.roleVerdict({id:staff},'four').grade,null);
    assert.ok(ctx.poetDpsFor(staff,'held').natural>0);
  }
  assert.ok(evaluate(`Object.keys(recruitDpsByFamily).every(id=>{
    const {natural,retribution,support,total,low,high}=recruitDpsFor(id);
    return total===natural+retribution+support && low<=total+1 && high>=total-1;
  })`));
  assert.equal(evaluate("recruitDpsFor('wisdom_of_the_ages').support"),2025000);
  assert.equal(evaluate("recruitDpsFor('wisdom_of_the_ages').retribution"),0);
  assert.equal(evaluate("recruitDpsFor('sa_san_white_moon_axe_pp').retribution"),11159947);
  assert.equal(evaluate("recruitDpsFor('legendary_season_spectral').total"),evaluate("recruitDpsFor('spectral_leaf').total"));
  assert.equal(evaluate("recruitDpsFor('wooden_saber').total"),0);
  assert.equal(evaluate("recruitDpsFor('undiscovered_weapon')"),undefined);
});
test('Spectral Leaf records landed charges as support and keeps distinct hunt conditions',()=>{
  const leaf=evaluate("recruitDpsFor('legendary_season_spectral')");
  const sword=evaluate("recruitDpsFor('legendary_season_leaf')");
  assert.equal(leaf.natural,0);
  assert.equal(leaf.total,4044304);
  assert.equal(leaf.support,1687621);
  assert.equal(leaf.high,4280712);
  assert.equal(Math.round(leaf.recording.dps),12427510);
  assert.equal(leaf.recording.mana,6582041);
  assert.ok(leaf.recording.hits/leaf.recording.casts>20);
  assert.equal(sword.basis,'Modeled');
  assert.equal(sword.recording,undefined);
});
test('matched held swaps include changes in pools for otherwise matching builds',()=>{
  ctx.stableMana=r=>r.mana.capMax;
  const model=evaluate('makeTierStudy')({}),otherTier=evaluate('makeTierStudy')({});
  for(const [weapon,cap,damage] of [['zibong_blade',8e6,900],['dark_staff',9e6,1200]]){
    for(let i=0;i<3;i++){
      const hunt=weapon+i,shared={hunt,room:'sentry',segment:hunt,source:'Capture',finished:true,lfg:6,size:2,
        duration:60000,date:1,lineup:'Ally',kit:'',mana:{capMax:cap},heldControl:'fixed equipment'};
      const spells=weapon==='dark_staff'?800:0;
      const wearer={...shared,id:hunt+'|Sonia',role:'Player',actor:'Sonia',weapon,damage,supportDamage:100,stats:{skills:{zap:{damage:spells},['proc:'+weapon]:{damage:damage-100-spells},['Weapon support · '+weapon]:{damage:100}}}};
      const ally={...shared,id:hunt+'|Ally',role:'mage',actor:'Ally',weapon:'winter_scepter',damage:100};
      for(const member of [wearer,ally]){
        model.add({...member,cave:weapon==='dark_staff'?'DRAGON_6':'Dragon6'});
        otherTier.add({...member,cave:weapon==='dark_staff'?'Dragon 5':'Dragon 6'});
      }
    }
  }
  const result=model.finish().catalog.get('["held","zibong_blade"]');
  assert.equal(result.scores.length,1);
  assert.equal(result.scores[0].v.cap,8e6);assert.equal(result.scores[0].peer.cap,9e6);
  assert.equal(result.tier,'B');
  const swap=result.scores[0];
  assert.ok(swap.v.direct+swap.v.support>swap.peer.direct+swap.peer.support);
  assert.equal(swap.peer.dps,1300/60);assert.equal(swap.v.dps,1000/60);
  assert.equal(otherTier.finish().catalog.get('["held","zibong_blade"]').tier,undefined);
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
