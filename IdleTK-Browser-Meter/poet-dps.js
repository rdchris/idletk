// Three pre-deploy Scales 6 segments on Dec 2. Projections use the same pools and coverage.
const poetDpsReference = {
  ...tierPartyReference,
  label: 'Dec 2 Scales 6 reference',
  setup: 'Dec 2, 2026 · Sonia and three recruits · 23.04M max mana · 12.99M max vita · 255 Will.',
  scope: 'Raw DPS for one weapon at a time. Restless Relic rank 2 can run two bag weapons. Shared targets, charges and debuffs can change what each adds. Held swaps use base editions unless a specific edition is shown.',
  mana: 23038180, vita: 12992996, partyDps: 193651079, effectivePartyDps: 153778170,
  sentryVita: 62734650, rollsPerSecond: 2.1, roomTargets: 287/26,
  defenses: .403, overchargeTargets: 53/11, overchargeDefenses: .445,
  seconds: 403.2312, overchargeInterval: 403.2312/11, meal:1.05
};

// Captured immediate hits before credit is moved to supporting effects. The bag
// comparison keeps the recorded staff; a held swap keeps the recorded bag setup.
const poetDpsRecorded = {
  held: {dark_staff: {natural:957104157, overcharge:495156936, support:0}},
  bag: {destiny_spear: {natural:3646372686, overcharge:930100982, effective:4307265941, support:0}}
};
const poetHeldEditions = {sevenleaf_sword:'sa_san_sevenleaf_sword_ppp',zibong_staff:'sa_san_zibong_staff_ppp'};

function poetProcHit(context, mana=0, vita=0, floor=0, basis='spell', flat=0) {
  const manaPart=context.mana*mana*(basis==='mixed'?1:poetDpsReference.will);
  const vitaPart=context.vita*vita;
  const raw=flat+(basis==='either'?Math.max(manaPart,vitaPart):manaPart+vitaPart);
  return Math.max(raw*context.defenses,floor*poetDpsReference.sentryVita);
}

// [Mana coefficient, vita coefficient, max targets, scaling, optional flat damage].
// A separate natural or overcharge rule below takes priority when the client has one.
const poetProcHitSpecs = {
  baronial_kagum_xu:[.5,.2,1,'mixed'], big_axe:[.65,0,3], bluestones_cutlass:[.4,0,Infinity],
  chung_ryong_scale:[.2,0,3], cimmerian_steel:[0,.2,1,'mixed',1250], corrupted_staff:[.45,0,1],
  cursed_staff:[.3,0,1], dark_scimitar:[0,1.5,1], dark_staff:[.7,0,59/18], destiny_spear:[.6,0,Infinity],
  faerie_light:[.55,0,1], fates_blade:[1.2,0,1], flameblade:[1,0,1], frost_sabre:[2.21*.45,0,1],
  midnight_broadsword:[0,.5,6], midnight_cutlass:[0,.055,Infinity], might_spear:[0,.75,6],
  molten_blade:[0,.155,Infinity], nimble_blade:[.35,0,1], sea_witchs_blade:[.48,0,Infinity],
  serpent_fan:[.35,.35,1,'mixed'], sevenleaf_sword:[1.6,0,1], spectral_leaf:[.6,0,1],
  staff_of_elements:[.75,0,1], stone_axe:[.5,0,8], sun_moon_sword:[1.3,0,1],
  vortex_dagger:[.75,0,4.5], white_moon_axe:[2.5,0,1], winter_scepter:[.2,.08,Infinity,'mixed'],
  yongsang:[.45,0,4.5], zangzes_club:[.5,.2,3,'either'], zibong_blade:[.6,0,5],
  zibong_staff:[.5,0,Infinity], zinte_club:[.96,0,1]
};
function poetStandardHit(id,context){
  const [mana,vita,,basis,flat]=poetProcHitSpecs[id];
  return poetProcHit(context,mana,vita,weaponData[id].floorPct,basis,flat);
}

const poetNatural = {
  baekhos_fang:c=>16*2.75*Math.max(.25*Math.max(c.vita,2*c.mana)*c.defenses,.04*poetDpsReference.sentryVita),
  baronial_kagum_xu:c=>poetStandardHit('baronial_kagum_xu',c)*(.75+.25*c.targets),
  bluestones_cutlass:c=>c.targets*(poetStandardHit('bluestones_cutlass',c)+.0075*poetDpsReference.sentryVita),
  chung_ryong_scale:c=>poetStandardHit('chung_ryong_scale',c)*3*2.25,
  fates_blade:c=>poetStandardHit('fates_blade',c)*.51,
  frost_sabre:c=>2*poetProcHit(c,2.21/2,0,.03),
  giasomo_stick:c=>.35*Math.max(c.vita,2*c.mana)*c.defenses*3.5*.64,
  gim_yi_spirit_blade:()=>.7*poetDpsReference.sentryVita,
  ilbon_knife:()=>.03*.6*9*poetDpsReference.sentryVita,
  kajangs_blade:()=>.75*.43*2*poetDpsReference.sentryVita,
  light_sword:c=>c.targets*poetDpsReference.sentryVita*(.022*c.defenses+.09*.05),
  midnight_cutlass:c=>c.targets*(poetStandardHit('midnight_cutlass',c)+.055*c.vita*c.defenses*.65),
  sevenleaf_sword:c=>.68*poetStandardHit('sevenleaf_sword',c)+.32*.175*poetDpsReference.sentryVita,
  spectral_leaf:c=>2.75*(poetStandardHit('spectral_leaf',c)+2*poetProcHit(c,.12,0,.0125)),
  staff_of_elements:c=>(3.4*poetStandardHit('staff_of_elements',c)+poetProcHit(c,1.2,0,.128)+1.4*poetProcHit(c,.2,0,.02))/4,
  stone_axe:c=>poetStandardHit('stone_axe',c)*7.5*.86,
  sun_moon_sword:c=>poetStandardHit('sun_moon_sword',c)*.5,
  white_moon_axe:c=>poetStandardHit('white_moon_axe',c)*.95,
  wisdom_of_the_ages:c=>poetProcHit(c,poetDpsReference.currentManaShare-.5,0,.06),
  zangzes_club:c=>3*(poetProcHit(c,.692,.2768,.04,'either')+.86*poetProcHit(c,.346,.1384,.04,'either')),
  zibong_blade:c=>poetStandardHit('zibong_blade',c)*4.3,
  zinte_club:c=>Array.from({length:8},(_,hop)=>poetProcHit(c,.96*.85**hop,0,.04)*.86**(hop*.32)).reduce((a,b)=>a+b,0)
};

const poetForced = {
  kajangs_blade:()=>.05*.43*poetDpsReference.sentryVita,
  midnight_cutlass:c=>poetProcHit(c,0,.055,.02),
  spectral_leaf:c=>poetProcHit(c,1.5,0,.105)
};

const poetSupport = {
  ghalebs_sword:c=>poetDpsReference.poetSwingDps*.3*1.65*c.defenses,
  midnight_sword:(c,rate)=>heldWakeDps(poetDpsReference.poetSwingDps,c.targets,rate,poetDpsReference.rollsPerSecond),
  war_axe:c=>poetDpsReference.poetSwingDps*.15*.54*c.defenses
};
const poetConditionalNotes = {
  baekhos_fang:'Assumes a Rampage chain reaches the 16-death cap and splashes 2.75 surviving targets on average.',
  do:'Models only eligible spell damage during Vanish.',
  giasomo_stick:'Models detonations. Ordinary bird swings are unpriced.',
  gim_yi_spirit_blade:'Assumes seven of twelve spirits land a hit on a non-boss.',
  ilbon_knife:'Assumes nine captain swings per summon. Troop slots and movement affect output.',
  life_lance:'Radiance needs effective healing and adjacent targets. Those hits have no usable reference sample.',
  midnight_sword:'Wake damage depends on attack order, competing sleep and surviving targets.',
  spectral_leaf:'Values Sonia’s strike and follow-up hits plus consumed recruit charges. More Leaf activations can refresh the shared charges. The Overcharge grants no charges.',
  swift_sword:'Defensive support can affect survival and uptime. It has no direct damage term.',
  white_sword:'Reduced self-costs are outside the damage estimate.',
  wisdom_of_the_ages:'Includes overflow and Enlightened. Additional casts enabled by recovered mana are outside the estimate.',
  white_moon_axe:'Natural activations cost 20% of current vita and require at least 25% max vita. Overcharge bypasses the cost. High raw DPS can lose value to overkill.',
  winter_scepter:'Support depends on time without an equal or stronger proc rend. This setup already had a recruit with Winter scepter.',
  zinte_club:'Assumes eight landed swings before the cooldown ends and eight reachable hits in the chain.'
};

function poetDpsFor(id,role){
  const family=tierFamily(id),stats=heldItemPools[family],effect=weaponData[family];
  if(!stats)return;
  const held=role==='held',reference=poetDpsReference;
  const edition=held?(poetHeldEditions[id]??id):id;
  const pools=held?heldGearPools(edition,reference):reference;
  if(!pools)return;
  const actual=(!held||pools.reference)?poetDpsRecorded[role]?.[family]:null;
  if(!held&&family==='midnight_sword')return {unavailable:true,basis:'Midnight sword’s bag wake effect is unverified'};
  if(!held&&!effect?.chance)return {unavailable:true,basis:'No weapon proc in a Restless Relic slot'};
  const {mana,vita}=pools;
  const staff=poetDpsRecorded.held.dark_staff;
  const referenceEffects=(staff.natural+staff.overcharge+staff.support)/reference.seconds;
  const gear=held?heldGearDamage(pools,reference,reference.partyDps-referenceEffects,{...heldDefaults,group:'four'}):null;
  const context={mana,vita,defenses:reference.defenses,targets:reference.roomTargets,armorSensitiveDps:reference.armorSensitiveDps};
  const spec=poetProcHitSpecs[family];
  const canOvercharge=!!spec||Object.hasOwn(poetForced,family);
  const rolls=reference.rollsPerSecond-(canOvercharge?1/reference.overchargeInterval:0);
  const rate=effect?.chance>0?1/(effect.icdMs/1000+(1/effect.chance-1)/rolls):0;
  const naturalHit=poetNatural[family]?.(context)??(spec?poetStandardHit(family,context)*Math.min(spec[2],context.targets):0);
  const forcedContext={...context,defenses:reference.overchargeDefenses};
  const forcedHit=poetForced[family]?.(forcedContext)??(spec?poetStandardHit(family,forcedContext):0);
  const natural=actual?actual.natural/reference.seconds:naturalHit*rate;
  const overcharge=actual?actual.overcharge/reference.seconds:canOvercharge?
    Math.max(forcedHit,poetProcHit(forcedContext,.75,.3,.08,'either'))*reference.overchargeTargets/reference.overchargeInterval:0;
  const buffDps=tierBuffDps(family,{targets:context.targets,spellDps:reference.spellDps,
    recruits:3,chargeHit:mana*.25*reference.will*.25},rate);
  const support=actual?actual.support/reference.seconds:
    tierArmorDps(family,context,rate,reference.rollsPerSecond)+(poetSupport[family]?.(context,rate)??0)+buffDps;
  const total=natural+overcharge+support+(gear?.gearDps??0);
  const incomplete=family==='life_lance';
  const delta=held&&!incomplete?total-(referenceEffects+gear.referenceGearDps):null;
  const basis=actual?(held?'Pre-patch weapon hits and modeled gear DPS':'Recorded before the patch with one active relic'):incomplete?'Partial estimate':effect||poetSupport[family]||tierArmorEffects[family]?'Modeled':'Gear only';
  const effective=Number.isFinite(actual?.effective)?actual.effective/reference.seconds:null;
  return {natural,overcharge,support,total,effective,...gear,delta,basis,incomplete,mana,vita,flatMana:pools.flatMana,
    edition:held?(pools.reference?'sa_san_dark_staff_ppp':edition):undefined,note:poetConditionalNotes[family]};
}
function poetRecommendedHeld(id){
  const effect=tierFamily(id),estimate=poetDpsFor(id,'held');
  const unpriced=estimate?.basis==='Gear only'&&weaponJudgments[effect]&&!tierDebuffLabel(effect);
  if(!estimate||estimate.incomplete||unpriced)
    return {effect,grade:null,reason:estimate?.note||'The Scales 6 model needs an estimate for the remaining weapon effect.'};
  const score=1+estimate.delta/poetDpsReference.partyDps;
  const dps=Math.round(estimate.delta).toLocaleString(undefined,{signDisplay:'exceptZero'});
  return {effect,grade:tierLabel(score),score,reason:'Modeled at the Dec 2 Scales 6 reference. '+dps+' party DPS against Sa san Dark Staff+++.'};
}
