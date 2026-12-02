// Base-edition item stats from client 722672a1fed8: mana, vita, requires two hands.
const heldItemPools = {
  "baekhos_fang": [6000, 4050, 0],
  "baronial_kagum_huan": [2500, 5000, 0],
  "baronial_kagum_xu": [0, 600, 0],
  "baroque_jangchang_chun": [44800, 0, 1],
  "baroque_jangchang_kui": [19200, 12800, 1],
  "bekyuns_spear": [450, 150, 1],
  "big_axe": [0, 2000, 0],
  "blood": [16000, 0, 0],
  "bluestones_cutlass": [1200, 1200, 0],
  "chaos_blade": [125, 10000, 0],
  "charm": [7500, 3200, 0],
  "chung_ryong_scale": [1100, 700, 0],
  "cimmerian_steel": [0, 120, 0],
  "concealed_jingum_jian": [250, 500, 0],
  "concealed_jingum_xie": [0, 600, 0],
  "corrupted_blade": [0, 0, 0],
  "corrupted_staff": [8000, 3000, 1],
  "covert_jingum_jian": [16000, 32000, 0],
  "covert_jingum_xie": [0, 51200, 0],
  "cryptic_jingum_jian": [32000, 64000, 0],
  "cryptic_jingum_xie": [0, 102400, 0],
  "crystal_staff": [35625, 8550, 1],
  "cursed_blade": [0, 0, 0],
  "cursed_staff": [2200, 2600, 1],
  "dark_scimitar": [0, 4000, 0],
  "dark_staff": [13000, 4000, 0],
  "deaths_head": [700, 300, 1],
  "destiny_spear": [1000, 2000, 1],
  "do": [0, 3500, 0],
  "electra": [0, 0, 0],
  "evening_fan": [100, 0, 0],
  "exalted_kagum_huan": [8000, 16000, 0],
  "exalted_kagum_xu": [0, 25600, 0],
  "faerie_light": [37500, 10800, 1],
  "fan": [200, 0, 0],
  "fates_blade": [0, 0, 0],
  "flameblade": [0, 0, 0],
  "flamefang": [400, 200, 0],
  "forsaken_blade": [0, 0, 0],
  "founders_blade": [0, 6000, 0],
  "fox_blade": [0, 0, 0],
  "frost_sabre": [0, 0, 0],
  "frozen_spear": [0, 0, 1],
  "fury_fan": [0, 0, 0],
  "gaudy_jangchang_chun": [14000, 0, 1],
  "gaudy_jangchang_kui": [6000, 4000, 1],
  "ghalebs_sword": [0, 6000, 0],
  "giasomo_stick": [1200, 800, 0],
  "gilded_jangchang_chun": [1200, 0, 1],
  "gilded_jangchang_kui": [500, 500, 1],
  "gim_yi_spirit_blade": [0, 300, 0],
  "han_kagum_xu": [0, 8000, 0],
  "honorable_kagum_huan": [250, 500, 0],
  "honorable_kagum_xu": [0, 600, 0],
  "hoof_sabre": [0, 0, 0],
  "hunangs_axe": [0, 0, 0],
  "ice_sabre": [375, 450, 0],
  "ilbon_knife": [0, 0, 0],
  "iron_sword": [0, 0, 0],
  "jeweled_jangchang_chun": [89600, 0, 1],
  "jeweled_jangchang_kui": [38400, 25600, 1],
  "jolt_trident": [2600, 400, 1],
  "ju_jak_staff": [20000, 0, 0],
  "kajangs_blade": [300, 500, 0],
  "legendary_season_cimmerian": [0, 120, 0],
  "legendary_season_crystal": [35625, 8550, 1],
  "legendary_season_do": [0, 3500, 0],
  "legendary_season_flameblade": [0, 0, 0],
  "legendary_season_lance": [5000, 800, 0],
  "legendary_season_leaf": [24000, 9900, 0],
  "legendary_season_light": [37500, 10800, 1],
  "legendary_season_spectral": [2500, 1200, 0],
  "legendary_season_stoneaxe": [3500, 800, 1],
  "legendary_season_yong": [9500, 3000, 0],
  "legendary_season_zinte": [6500, 1500, 0],
  "life_lance": [5000, 800, 0],
  "light_sword": [50, 200, 0],
  "long_spear": [800, 150, 1],
  "magnetic_jipanee_tai": [6000, 4000, 0],
  "magnetic_jipanee_xun": [14000, 0, 1],
  "maxcaliber": [0, 0, 0],
  "meteor_fan": [4000, 0, 0],
  "midnight_broadsword": [1250, 10500, 0],
  "midnight_cutlass": [400, 400, 0],
  "midnight_sword": [900, 500, 0],
  "might_spear": [100, 400, 1],
  "military_fork": [0, 0, 1],
  "molten_blade": [0, 300, 0],
  "moonblade": [0, 0, 0],
  "mystic_jipanee_tai": [76800, 51200, 0],
  "mystic_jipanee_xun": [179200, 0, 1],
  "nimble_blade": [350, 250, 0],
  "noble_kagum_huan": [16000, 32000, 0],
  "noble_kagum_xu": [0, 51200, 0],
  "obscure_jingum_jian": [2500, 5000, 0],
  "obscure_jingum_xie": [0, 8000, 0],
  "ornate_jangchang_chun": [179200, 0, 1],
  "ornate_jangchang_kui": [76800, 51200, 1],
  "poet_whip": [200, 0, 0],
  "regal_kagum_huan": [32000, 64000, 0],
  "regal_kagum_xu": [0, 102400, 0],
  "runed_dagger": [0, 0, 0],
  "runic_jipanee_tai": [500, 500, 0],
  "runic_jipanee_xun": [1200, 0, 1],
  "rusty_shortsword": [0, 0, 0],
  "sea_witchs_blade": [800, 1500, 0],
  "serpent_fan": [150, 150, 0],
  "sevenleaf_sword": [24000, 9900, 0],
  "sa_san_sevenleaf_sword_ppp": [921600, 380160, 0],
  "spectral_leaf": [2500, 1200, 0],
  "spike": [0, 8000, 0],
  "staff_of_elements": [15000, 4000, 0],
  "star_staff": [3000, 0, 1],
  "starry_fan": [1200, 0, 0],
  "steelthorn": [0, 0, 0],
  "stone_axe": [3500, 800, 1],
  "sun_moon_sword": [300, 900, 0],
  "surge": [8500, 7600, 0],
  "swift_dagger": [0, 0, 0],
  "swift_sword": [100, 150, 0],
  "tainted_blade": [0, 0, 0],
  "titanium_lance": [2500, 300, 1],
  "unearthly_jipanee_tai": [19200, 12800, 0],
  "unearthly_jipanee_xun": [44800, 0, 1],
  "veiled_jingum_jian": [8000, 16000, 0],
  "veiled_jingum_xie": [0, 25600, 0],
  "viper_stick": [0, 0, 0],
  "vortex_dagger": [1500, 1200, 0],
  "wand_of_fire": [15000, 0, 0],
  "war_axe": [500, 1000, 0],
  "white_moon_axe": [1000, 0, 0],
  "white_sword": [0, 0, 0],
  "wicked_staff": [900, 200, 1],
  "winter_scepter": [4000, 2500, 0],
  "wisdom_of_the_ages": [600, 0, 0],
  "wonderous_jipanee_tai": [38400, 25600, 0],
  "wonderous_jipanee_xun": [89600, 0, 1],
  "wooden_saber": [0, 0, 0],
  "yongsang": [9500, 3000, 0],
  "zangzes_club": [0, 2500, 0],
  "zibong_blade": [0, 1500, 0],
  "zibong_staff": [2500, 800, 0],
  "sa_san_zibong_staff_ppp": [96000, 30720, 0],
  "zinte_club": [6500, 1500, 0],
};
// Scales 6 reference, Sa San Dark Staff+++ with Immortality Charm++.
const heldReference={mana:9403303,vita:6000000};
const heldDefaults={group:'raid',manaShare:80,vitaShare:10,targets:20,fangHits:6,buffRealized:100};
// Exact Dark staff cards from the field guide. The family row represents Sonia's equipped Sa san+++.
const darkStaffCards={
  dark_staff_p:[14950,4600],enchanted_dark_staff_p:[29900,9200],il_san_dark_staff_p:[47840,14720],
  ee_san_dark_staff_p:[95680,29440],sam_san_dark_staff_p:[191360,58880],sa_san_dark_staff_p:[382720,117760],
  sa_san_dark_staff_pp:[432640,133120],sa_san_dark_staff_ppp:[499200,153600]
};
function heldGearPools(id,reference,actual){
  const key=id.toLowerCase().replace(/[ -]+/g,'_').replace(/\++$/,plus=>'_'+'p'.repeat(plus.length));
  const family=tierFamily(key),stats=heldItemPools[key]||heldItemPools[family];
  if(!stats)return null;
  const [staffMana,staffVita]=darkStaffCards.sa_san_dark_staff_ppp;
  const staffReference=key==='dark_staff'||key==='sa_san_dark_staff_ppp';
  if(family==='dark_staff'&&!staffReference&&!darkStaffCards[key]&&!actual)return null;
  const [flatMana,flatVita]=staffReference?darkStaffCards.sa_san_dark_staff_ppp:darkStaffCards[key]||stats;
  const twoHands=stats[2],meal=reference.meal??1;
  const emptyMana=reference.mana-Math.round(staffMana*1.05*meal),emptyVita=reference.vita-staffVita;
  // Empty main hand retains Immortality charm++. Its +7% item bonus hits the +5% gear cap.
  const mana=actual?.mana??Math.round(twoHands?emptyMana/1.05+(flatMana-10400)*meal:emptyMana+1.05*flatMana*meal);
  const vita=actual?.vita??(emptyVita+flatVita-(twoHands?5200:0));
  return {mana,vita,emptyMana,emptyVita,twoHands,flatMana,flatVita,reference:staffReference&&!actual};
}
function heldGearDamage(pools,reference,otherDps,settings){
  const {mana,vita,emptyMana,emptyVita}=pools,raid=settings.group==='raid';
  // Partition the selected non-weapon mana-sensitive DPS. Sonia's own spells use her actual mana.
  const activeDps=settings.targets===0?0:otherDps;
  const manaSlope=activeDps*settings.manaShare/100/reference.mana;
  const ownSlope=Math.min(manaSlope,2.28*(.83/1.2+1.45/20));
  const sharedMana=(m,v)=>raid?Math.max(m,v/2):m;
  const otherManaSlope=(manaSlope-ownSlope)*reference.mana/sharedMana(reference.mana,reference.vita);
  const vitaSlope=activeDps*settings.vitaShare/100/reference.vita;
  const soniaManaDps=(mana-emptyMana)*ownSlope;
  const sharedGain=(m,v)=>otherManaSlope*(sharedMana(m,v)-sharedMana(emptyMana,emptyVita))+vitaSlope*(v-emptyVita);
  const otherPoolDps=sharedGain(mana,vita);
  const gearDps=soniaManaDps+otherPoolDps;
  const referenceGearDps=(reference.mana-emptyMana)*ownSlope+sharedGain(reference.mana,reference.vita);
  return {soniaManaDps,otherPoolDps,gearDps,referenceGearDps,poolDelta:gearDps-referenceGearDps};
}
// Armor-sensitive party hits in Sonia's Nov 30 four-person Scales 6 reference.
const tierPartyReference={partyDps:179657630,armorSensitiveDps:83243425,defenses:.47,poetSwingDps:21000000,
  spellDps:50000000,will:2.28,currentManaShare:10423286/14603735};
// Extra damage over the same attacks without the weapon buff. Only ordinary activations grant it.
const tierDamageBuffs={
  do:{label:'Vanish',dps:(c,rate)=>c.spellDps*.60*Math.min(1,3*rate)},
  spectral_leaf:{label:'Leaf charges',dps:(c,rate)=>3*c.recruits*c.chargeHit*rate},
  wisdom_of_the_ages:{label:'Enlightened',dps:(c,rate)=>c.spellDps*.10*Math.min(1,10*rate)}
};
function tierBuffDps(id,context,naturalRate,realized=100){
  if(!(context.targets>0)||!(naturalRate>0)||!tierDamageBuffs[id])return 0;
  return tierDamageBuffs[id].dps(context,naturalRate)*realized/100;
}
// Available is the assumed share of hits with room for this channel's extra AC.
// The reference includes Scourge and a recruit Winter scepter.
const tierArmorEffects={
  bluestones_cutlass:{points:10,available:.10},
  chung_ryong_scale:{points:6,targets:3,available:.72},
  corrupted_blade:{points:24,targets:3,onHitChance:.04},
  corrupted_staff:{points:8,targets:1,available:.72},
  crystal_staff:{points:15,targets:8.27},
  cursed_blade:{points:21,targets:1,onHitChance:.04},
  cursed_staff:{points:6,targets:1,available:.72},
  fates_blade:{points:6,targets:1,available:.72,procShare:.51},
  forsaken_blade:{points:27,targets:3,onHitChance:.04},
  staff_of_elements:{points:8,targets:1,available:.72,procShare:.25},
  tainted_blade:{points:12,targets:1,onHitChance:.04},
  winter_scepter:{points:8,available:.72}
};
function tierDebuffLabel(id){
  if(tierArmorEffects[id])return 'Armor break';
  return id==='midnight_sword'?'Wake bonus':'';
}
function tierArmorDps(id,context,naturalRate,rollsPerSecond){
  const effect=tierArmorEffects[id];
  if(!effect||!(context.targets>0))return 0;
  const applications=effect.onHitChance?rollsPerSecond*effect.onHitChance:naturalRate*(effect.procShare??1);
  const targetShare=Math.min(context.targets,effect.targets??Infinity)/context.targets;
  // Four surviving seconds per application. Refreshes provide coverage only once.
  const coverage=-Math.expm1(-applications*4*targetShare);
  return context.armorSensitiveDps*(effect.points/100/context.defenses)*coverage*(effect.available??1);
}
// Scales 6 wake-hit estimate for the held Midnight sword. A room proc finds up to six sleepers.
function heldWakeDps(swingDps,targets,naturalRate,rollsPerSecond){
  if(!(targets>0))return 0;
  return swingDps*.15+naturalRate*Math.min(6,targets)*(swingDps/rollsPerSecond)*.35;
}
function heldProjection(id,settings=heldDefaults,actual){
  const pools=heldGearPools(id,heldReference,actual);
  if(!pools)return null;
  const {mana,vita}=pools;
  const clan=settings.group==='raid',targets=settings.targets;
  // Scenario values for party output other than the held weapon's proc.
  const otherDps=settings.otherDps??(clan?150e6:45e6);
  const gear=heldGearDamage(pools,heldReference,otherDps,settings);
  const {poolDelta}=gear;
  const effect=tierFamily(id),proc=weaponData[effect];
  // Expected seconds between natural procs with one eligible roll per second.
  const interval=p=>p.icdMs/1000+1/p.chance-1;
  const nearby=Math.min(targets,4);
  const damage={
    dark_staff:.7*mana*(targets/2),zibong_staff:.5*mana*targets,zibong_blade:3*mana,
    baekhos_fang:.25*Math.max(vita,2*mana)*settings.fangHits,
    winter_scepter:(.08*vita+.2*mana)*targets,bluestones_cutlass:.4*mana*targets,sea_witchs_blade:.48*mana*targets,
    flameblade:mana,white_moon_axe:2.5*mana,stone_axe:.5*mana*Math.min(8,targets),
    midnight_broadsword:.5*vita*Math.min(8,targets),vortex_dagger:.75*mana*nearby,
    big_axe:.65*mana*nearby,frost_sabre:(targets===1?.99:2.21)*mana,destiny_spear:.6*mana*targets,
    faerie_light:.55*mana,yongsang:.45*mana*nearby,sun_moon_sword:.65*mana,
    nimble_blade:.35*mana,cursed_staff:.3*mana,corrupted_staff:.45*mana,
    chung_ryong_scale:.6*mana*nearby,cimmerian_steel:1250+.2*vita,molten_blade:.155*vita*targets,
    midnight_cutlass:.22*vita*targets,baronial_kagum_xu:(.2*vita+.5*mana)*(.75+.25*targets),
    serpent_fan:.35*(mana+vita),might_spear:.75*vita*nearby,dark_scimitar:1.5*vita,
    sevenleaf_sword:1.6*mana,spectral_leaf:1.8*mana,
    wisdom_of_the_ages:mana*Math.max(0,tierPartyReference.currentManaShare-.5)*tierPartyReference.will,
    staff_of_elements:.75*mana,fates_blade:.6*mana
  };
  const baselineProc=.7*heldReference.mana*(targets/2)/interval(weaponData.dark_staff);
  const priced=Number.isFinite(damage[effect])&&proc?.chance>0;
  const naturalRate=proc?.chance>0?1/interval(proc):0;
  const procDps=priced&&targets>0?damage[effect]/interval(proc):0;
  const partyScale=(otherDps+poolDelta)/tierPartyReference.partyDps;
  const armorSensitiveDps=partyScale*tierPartyReference.armorSensitiveDps;
  const armorDps=tierArmorDps(effect,{targets,armorSensitiveDps,defenses:tierPartyReference.defenses},naturalRate,1);
  const wakeDps=effect==='midnight_sword'?heldWakeDps(partyScale*tierPartyReference.poetSwingDps,targets,naturalRate,1):0;
  const debuffDps=armorDps+wakeDps;
  const buffDps=tierBuffDps(effect,{targets,spellDps:partyScale*tierPartyReference.spellDps,
    recruits:clan?9:3,chargeHit:mana*.25*tierPartyReference.will},naturalRate,settings.buffRealized);
  const incomplete=!priced&&!tierDebuffLabel(effect)&&!tierDamageBuffs[effect]&&(!!proc||!!weaponJudgments[effect]);
  const delta=poolDelta+procDps+debuffDps+buffDps-baselineProc;
  return {...pools,...gear,delta,procDps,debuffDps,buffDps,baselineProc,incomplete,
    contribution:gear.gearDps+procDps+debuffDps+buffDps,
    score:1+delta/(otherDps+baselineProc)};
}
function heldVerdict(id,settings,actual){
  const p=heldProjection(id,settings,actual);
  if(!p)return {effect:id,grade:null,reason:'No catalog pool values for this edition.'};
  const signed=n=>(n>=0?'+':'')+Math.round(n).toLocaleString();
  const edition=actual?'Entered equipped totals':p.reference?'Sa San Dark Staff+++ reference':('Base edition, charm '+(p.twoHands?'removed':'kept'));
  const effect=tierFamily(id);
  const debuff=tierDebuffLabel(effect);
  const buff=tierDamageBuffs[effect]?.label;
  const support=debuff?' '+debuff+' adds '+Math.round(p.debuffDps).toLocaleString()+' party DPS.':
    buff?' Added DPS from '+buff+' is '+Math.round(p.buffDps).toLocaleString()+'.':'';
  return {effect,grade:p.incomplete?null:tierLabel(p.score),projection:p,
    reason:edition+'. '+p.mana.toLocaleString()+' mana ('+signed(p.mana-heldReference.mana)+'), '+p.vita.toLocaleString()+' vita ('+signed(p.vita-heldReference.vita)+'). Pool change versus the reference staff: '+signed(p.poolDelta)+' party DPS.'+support+' '+(p.incomplete?'Weapon effect unpriced. It needs '+Math.max(0,Math.round(p.baselineProc-p.poolDelta)).toLocaleString()+' DPS from its effects to break even.':'Estimated net change including modeled weapon damage: '+signed(p.delta)+' DPS ('+(100*p.score).toFixed(1)+'% of reference).')};
}
