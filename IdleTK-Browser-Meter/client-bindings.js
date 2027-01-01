// Signatures are literal client source. @ matches one identifier and # captures the binding.
const clientBindingPatterns={
  kk:["function #(@,@,@=@?._scene?.time?.now??0){let @=Number(@)||0"],
  Dw:["._combatSampleBound=!0},@(@,@){if(!#)",".xpAwarded+=Number(@)||0)},@(@,@){if(!#||@<@&&@-@<=",".dmgTaken+=@),@(@,@,@))},@(@,@){if(!#)"],
  y_:["\"function\"?@:function(...s){let @=@;#=","\"function\"?@:function(...s){let @=#;","\"function\"&&(@.addEvent=function(@){let @=#!="],
  ou:[".getByIdentifier?.(@)?.name??@,@=#(@)",".redressClanMember?.(@,@)??[],@=#(@)","\"Soldier\"}@(@){let @=@?._isRecruit?#(@.@)"],
  YDe:[".entries(@))@.key=@;var @=.5,#=",".entries(@))@.key=@;for(let[@,@]of @.entries(@))@.key=@;var @=.5,#="],
  wn:["\"dead_flesh_mage\");try{@(@,@,@)}@{#.@(@)",".leafCharges=0,@.leafUntil=0);let @=#",".propagateThroughTimers(@.time),#.@(@()"],
  cV:[".overchargeReadyAt&&Math.random()<@&&#(@,","._weaponProc)&&@._procActor&&#(@.@,","._procActor&&#(@.@,"],
  Pm:["._sleepFxId=@)},@({@:@,@:@,@:@}){let @=#(@,","._spiteBank)||0);if(@<=0)return!1;let @=#(@,",".dmgMult*@*@})},@({@:@,@:@,@:@}){let @=#(@,"],
  Ude:[".element);return Math.max(Number(@)||0,@)}var @=@;function @(@,@,@,@){let @=@(@,@,#)","function @(@){return Math.max(@,(Number(@)||1)*@)}var @=.02,@=8@,#="],
  Fr:["._appearance,@(this).map(@=>@.id)),@=@?#(@)","\"legendary\"||@(@)||@(@,@))@;let @=#(@)",".getByIdentifier?.(@.legendaryId):null,@=@?#(@)"],
  Bm:[".genderVariant)]:null)??null:null}function #(@)",".kitScale,@:@.def?@(@.def):null,@:@.def?#(@.@)",".applyLegendary?.({@:@.def?@(@.def):null,@:@.def?#(@.@)"],
  n7:["\"maxMana\",@)),this._curseBlade=#","\"Requires both hands - cannot hold a shield\");let @=#(@)","\"Forsake\",@:!0}};function #(@)"],
  ts:[".autoDepositUnlocked(@)&&@(@)){let @=#(@)",".genderVariant;return!!@&&!!@?.has?.(#(@)","\"legendary\"||!@(@))return null;let @=#"],
  en:["._tierFamilyForEntryMap(@);if(!@||#",".caveSystem];if(!@)return null;let @=#(@.@)",".caveSystem,@=@(@)?.family??null,@=@?#"],
  pt:[".XP_GLOBAL_SCALE),@=@&&@(@),@=@&&@(@,#.@(@)",".applyLevelUpStats(@);return @.xp=@>1?#.@(@-1,",".activeExpCharm?.remainingExp)||0,@=#"],
  Ft:[".currentHp<=(@.maxHp??0)*@;return @?(#(@,",".zinteCharges=0;let @=@*@,@=@(@);#(@,",".isCharmed?.(@));if(!@)@;let @=@(@);@+=#(@,"],
  ro:[".zinteCharges=0;let @=@*@,@=@(@);@(@,@,#(@,","\"function\"?@.overchargeHitVs(@,@,@):#(@,",".dmgMult+@*@)})},@(@,@,@){return #(@,"],
  yh:[".procRendAc)||0,@);let @=@(@);@(@,@,#(@,",".floor((@.maxHp??0)*@)),@=(@,@,@,@,@)=>#(@,",".vitaMult),@=0;for(let @ of @)@.alive&&(@(@,@,#(@,"],
  E1:[".vitaMult*@*@})},@(@,@,@){return #(@,",".depth+1,{@:!0})}catch{}};@(@),@(@,@,#(@,",".container.depth+1,{@:!0})}catch{}};@(@),@(@,@,#(@,"],
  RDe:[".perHit>@.perHit?@:@},@(@,@,@){return #(@,",".vitaMult!=null&&@.dmgMult>0?#(@,",".alive;@++){let @=@(@);@+=@(@,@,#(@,"],
  zm:["\"AVALANCHE\",10079487)}return @(@,@,@,@=>#(@,","\"neutral\",@)};return @(@[0]),@(@,@,@,@[0],@=>{#(@,",".identifier]??@}function #(@,"],
  Ede:[".dmgMult+@*#,"],
  Pvt:[".alive)return;let @=@(@);@(@,@,@(@,@,@,#,",".delayedCall(@*@,()=>{if(!@.alive)return;let @=@(@);@(@,@,@(@,@,@,#,"],
  ZS:[".zangzeMomentum)||0,@),@=@+@*@;return #(@,",".length===1?@*@:@/@.length;return #(@,",".procRendAc=Math.max(Number(@.procRendAc)||0,@);#(@,"],
  VL:[".dmgMult*(1+@)*@}),@=@(this,@,@,{@:1+#,","\"Gim Yi\",@=12,@=5@,@=.1,@=6,@=5,@=.6,@=.05,@=.5,@=.2,#=",".dmgMult*(1+@)*@}),@=@(this,@,@,{@:1+@,@:this.vitaMult*(1+#)"],
  EDe:[".scene,@,@)!==!1){@.overchargeReadyAt=@+#;",".overchargeReadyAt=@+#;","function @(@){return Math.max(@,(Number(@)||1)*@)}var @=.02,#="],
  Bz:["\"drench\",@:199,@:56,@:6732765}],@=6,@=8,#="],
  BNe:["\"drench\",@:199,@:56,@:6732765}],#="],
  KNe:["\"drench\",@:199,@:56,@:6732765}],@=6,#="],
  pf:[".maxMana)||0)*(Number(@.coeff)||0)*#(@)",".maxMana)||0)*@.bloomManaCoeff*#(@)",".landed(Math.max(@.maxMana*(@[@.rank]??0)*#(@.@)"],
  Ho:["\"wild_kills\"),@._isSentryType(@.type)?#(@.@,","._autoCastBlockReason={@:@,@:@}}return @&&#(@.@,","._invVersion=(@._invVersion??0)+1),#(@,"],
  C_:["._procActor,@,@._weaponProc,@)}return #(@,",".player;if(@&&(@===@||@?._isRecruit)&&#(@,",".expiresAt??0)>@+@&&Number(@.deduction)<=@||(#(@,"],
  Bo:[".sanctuaryRank??3]??@[3],@=@(@,#.@.@,",".EMPOWER,@)}function @(@,@){let @=@(@,#.@.@,","._procActor,@,@._weaponProc,@)}return @(@,#.@,"],
  B1:["\"inspire_poet\":{let @=@[@]??#[1];","\"inspire_poet\":{let @=#[@]??@[1];","\"inspire_poet\");if(!@(@,@,@))return!1;let @=@.time.now;return @(@,@.HASTE,#[@]??1.1,"],
  h7:[".recruitDps*@*(@*(1+@)-1)*(#/1@)","\"instantly\" @ @, @ @ @ @ @ #",".HASTE,@[@]??1.1,#,"],
  T1:[".applyDefenseModifiers(Math.ceil(@*#(@,","._manaSwingCoeff*@(@)*@;let @=@*#(@,",".floor(@(@,@(@))*@*@*this._kitScale*@(@)*#(@.@,"],
  A1:[".EMPOWER,@)}function @(@,@){let @=#(@,","._buffFx=new @);for(let @ of @){let @=!!#(@,",".sanctuaryRank??3]??@[3],@=#(@,"],
  X7:["._isRecruit||this._poetGroup?#(@,","._poetGroup?#(@,",".delayedCall(@,()=>@(@)):@(@)}}function @(@,@){let @={@:{@:()=>#(@.@)"],
  D1:["._isRecruit||this._poetGroup?@(@,#(@)",".gridRow)));if(!@.length)return 0;let @=#(@)",".expiresAt-@)/1@),@=Math.ceil(#(@)"],
  kr:["\"valor_poet\"]));function @(@){return #(@)","._honeSpellMult);return @>0?@:1}function #(@)",".knownSpells;if(!@?.size)return 0;let @=#(@)"],
  p7:["\"hyun_moo_revival\":{let @=@[@]??#[1],","\"hyun_moo_revival\":{let @=#[@]??@[1],","._isRecruit);@(@,@.EMPOWER,#[@]??1.1,"],
  m8:["._isRecruit);@(@,@.EMPOWER,@[@]??1.1,#,",".EMPOWER,@[@]??1.1,#,",".freeze({@:-80,@:70}),@=[0,1.1,1.18,1.26,1.34,1.42,1.5],#="],
  Dn:["\"precision_blitz_rogue\":{let @=@(@,@),@=#(@,",".cooldownByRank;return @.isArray(@)?#(@,","\"precision_blitz_rogue\":{let @=#(@,"],
  g2:["\"valor_poet\":{let @=Math.round(((#[@]??1)",".CANDELABRA,@:10,@:6},@:{@:@.BRAZIER,#:12,","._platesUsed=(this._platesUsed??0)+1,{#:@,"],
  r7:["\"valor_poet\"));@.activeEffects?.set?.(#,",".activeEffects??[]);@.set(#,",".uptime,@=new @(@.activeEffects??[]);@.set(#,"],
  j0:["\"s you and your recruits take \"+Math.round((1-#[1])","._radiateHeal(@,@))}let @=#","._radiateHeal(@,@))}let @=@[@.sanctuaryRank??3]??#[3],"],
  H1:[".alive&&!@){@(@,@.SANCTUARY,@,#,",".SANCTUARY,@[@]??.85,#,",".depth??0)+1,@)}let @=@.time.now;return @(@,@.SANCTUARY,@[@]??.85,#,"],
  j4:["\"hyun_moo_spite_poet\");return @(@,@,@)?(@.activeEffects?.set?.(#,","function @(@,@,@,@,{@:@=!1}={}){let @=Number(@.activeEffects.get(#)"],
  l7:["\"hyun_moo_spite_poet\");return @(@,@,@)?(@.activeEffects?.set?.(@,{@:@+#,","\"wind_spirit\",@:50,@:60,@:100,@:40,#","\"rampage\",@:6@,@:150,@:15,@:90,@:30,#"],
  k2:[".appearance??null);@}if(@!==#)",".spawnWindMaster?.(@,{@:@,@:@})?(@.activeEffects?.set?.(#,",".summonShadow?.(Math.min(6,Math.max(1,Number(@.rank)||1)),@,@.appearance??null);@}if(@!==#)"],
  Um:["\"invoke-hold\",!1;let @=Math.floor(@*#)","\"RETRIBUTION pours \"+Math.round(#*100)",".floor(@.maxMana*@*#)"],
  h4:[".sunderedAc)||0,@):@}function #(@,",".sunderAcByRank[@]??30,@=@>=@?@:[@];for(let @ of @)#(@,",".length?@(@,@):@(@,@,@)}function @(@,@,@,@){#(@,"],
  T2:["\"scourge_poet\":{let @=@[@]??@[1],@=#[@]??@[1],","\"scourge_poet\":{let @=@[@]??@[1],@=@[@]??#[1],","\"Mythic Carousel\",@:@,@:2,#:5,"],
  l0e:["\"requiem_poet\");if(!@(@,@,@))return!1;let @=@.time.now;for(let @ of @){let @=@.stun?.(@,#,"],
  MV:["\"requiem_poet\":{let @=@[@]??@[1],@=#[@]??@[1],","\"requiem_poet\":{let @=@[@]??@[1],@=@[@]??#[1],",".sleep=@),@.fatigueUntil=@+(#[@]??4@)"],
  EV:[".fatigueUntil=@+(@[@]??4@),@.fatigueMult=#[@]??1.04}","\"requiem_poet\":{let @=@[@]??#[1],","\"requiem_poet\":{let @=#[@]??@[1],"],
  bV:[".isDummy&&!(Number(@.sleep)>#)","\"Waking blow\",@(#,",".sleep)>@)&&(@.sleep=#)"],
  y0e:["\"fear_warrior\");for(let @ of @)#(@,","\"vex_mage\");return @(@,@,@)?(#(@,",".length?@(@,@):@(@,@,@)}function #(@,"],
  H_:["\"vex_mage\");return @(@,@,@)?(@(@,@,@[@]??@[1],#[@]??@[1])","\"vex_mage\":{let @=@[@]??#[1],",".isBoss?Math.max(@,@):@}var #="],
  xa:["\"approach_mage\",@,@,@.maxMana);return #(@,","\"potence_warrior\")??{@:{@:30}};if(!#(@,","\"invincibility_warrior\")??{@:{@:100}};if(!#(@,"],
  Y0:["\"vex_mage\":{let @=@[@]??@[1],@=@[@]??#[1];","\"vex_mage\");return @(@,@,@)?(@(@,@,#[@]??@[1],","\"vex_mage\");if(!@(@,@,@))return!1;let @=#[@]??@[1];"],
  H7t:["\"ju_jak_curse_mage\"));for(let @ of @)#(@,","function @(@,@,@,@){@(@,@,@,@)}function #(@,"],
  z1:["\"ju_jak_curse_mage\"));for(let @ of @)@(@,@,@,#)","\"ju_jak_curse_mage\",()=>#,"],
  bSt:[".length)return!1;for(let @ of @){#(@,",".isCharmed?.(@)&&@(@(@,@),@)<=@);if(!@.length)return!1;for(let @ of @){#(@,"],
  Ms:["._enlightenedUntil=@+@,@){let @=#(@)",".recalculateEquipmentStats?.();let @=#(@)",".currentHp??0;if(!@||@<@*@)return!1;let @=#(@)"],
  FDe:[".draining=!1,@.exit(@)}return!0}var @=.1,@=2@,@=15,@=10,#="],
  KDe:[".draining=!1,@.exit(@)}return!0}var @=.1,@=2@,#="],
  IL:["\"venomBlade\");!@||@.expiresAt<=@||#(@,",".recordDamage?.(@,@)}function #(@,",".floorPct,@),@,{@:7314800,@:!1}),@.alive&&#(@,"],
  T_:[".venomNextTickAt=@+@,!0}var @=0,@=12@,#=","._bestiaryCurrentZoneLabel=!0,@(@,@,{#:@,","\"Brimming Vessel\" @ @ @ @ @ @ @{@} @ (# @ @{@}"],
  R1:["._stunnedUntil)||0)&&(@.sleep=#)",".sleep);@?.alive&&@>1&&@<#",".alive&&@>1&&@<#"],
  qL:["\" tiles sleep for \"+Math.round(#/1@)",".sleep=@)}!@?.alive||!@.stun?.(@,#,","._sleepFxId=@)},@({@:@,@:@,@:@}){let @=@(@,@,@),@=0;for(let @ of @)@.stun?.(@,#,"],
  ld:["\"Lullaby\",@:.1,@:2@,@:null,@:305,@:#,",".freeze({@:11,@:11,@:5,@:10,@:#,",".bossClampMs??0,@:!0});if(@===!1)return!1;@&&(@._sleepFxId=#)"],
  F0:["\"sleep\":{@.stun?.(@,@,void 0,{@:!0})&&(@.sleep=#,",".alive&&@.stun?.(@,@,void 0,{@:!0})&&(@.sleep=#,"],
  XR:["._stunnedUntil)||0,@)}function #(@,","._charmedUntil)>@}@(@=0){let @=#(@,","._onLeash?.(this))}@(@,@,@,{@:@=!1}={}){return @(this,@,@,@),!0}@(@=0){#(@,"],
  s8:[".dmgMult,@:@=1,@:@=null}={}){let @=#(@,","._isRecruit)&&@(@,@.LEAF_POUR,#(@,",".floor((@.maxMana??0)*@)),#="],
  Zz:["._isRecruit)&&@(@,@.LEAF_POUR,@(@,#)","\" swings carry \"+Math.round(#*100)",".LEAF_POUR,@(@,#)"],
  LNe:["._isRecruit)&&@(@,@.LEAF_POUR,@(@,@),#,",".leafCharges=@-1,@.leafUntil=@+#)",".LEAF_POUR,@(@,@),#,"],
  jde:[".maxMana,(@.mana??0)+@),@._enlightenedUntil=@+#,",".alive;if(@<=0&&!@)return @._enlightenedUntil=@+#,"],
  gl:[".playSpellFxById?.(@,@,@,@)}function #(@,",".recalculateEquipmentStats?.()),#(@,",".tragedyNextTickAt)||1/0,@+@),@++));return #(@,"],
  i7t:["\"spellDamage\",@)}@.aggroFromHit?.();let @=#(@,",".aggroFromHit?.();let @=#(@,","function @(@){return @-@}function #(@,"],
  Oe:["._tierFamilyForEntryMap(@);return!@||#[@(@)",".caveCycleEnabled||!@[@]?.noSpawn?@:@(#[@.@],","._activeCaveSysKey(@)):null}@(@){let @=#[@(@)"],
  dt:[".computeMobHitChance(@,@)/100,@=1+2*(#",".poolSwingAddendWithGearDelta=()=>0;let @=#","._attackAnimUntil=@+@;let @=this._scene,@=#.@(@,"],
  os:[".triggerScreenFlash?.(16729156,.2,250),#(@,",".zangzeMomentum=Math.min(@,@+1),#(@,",".expiresAt=Math.max(@.expiresAt??0,@)),#(@,"],
  ke:["._scheduleNextSpawn())})}@(){let @=!!#","._tierFamilyForEntryMap(@);if(!@||@(#","._announceAllianceKill(@.type);{let @=#"],
  Lvt:[".delayedCall(@*@,()=>{if(!@.alive)return;let @=@(@);@(@,@,@(@,@,#,@,@.time.now)"],
  Ade:["rends all of their armor by +\"+@+\" for \"+Math.round(#/1e3)"],
  Sde:["rends all of their armor by +\"+#+\" for \"+Math.round("],
  QNe:["its armor is broken by +\"+@+\" for \"+Math.round(#/1e3)"],
  qNe:["its armor is broken by +\"+#+\" for \"+Math.round("],
  Nvt:[".procRendUntil??0,@+#),@.procRendAc=Math.max(Number(@.procRendAc)||0,@);else if(@.rider===\"drench\""],
  Ovt:[".procRendAc)||0,#);else if(@.rider===\"drench\""],
  J$e:[".estimatePlayerSwingDamage(@,@,{liveArmorAt:@})*#*@);@=Math.max(@,@,@)"]
};

function uniqueClientBinding(source,pattern){
  const identifier='[A-Za-z_$][\\w$]*';
  const expression=pattern.split(/([#@])/).map(part=>{
    if(part==='#')return '('+identifier+')(?![\\w$])';
    if(part==='@')return identifier;
    return part.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&');
  }).join('');
  const search=new RegExp(expression,'g');
  const match=search.exec(source);
  return match&&!search.exec(source)?match[1]:null;
}
// This generation swaps the actor and owner locals and records staff modifiers
// together. Older signatures can also match unrelated constants in these builds.
const modernBindings={
  BNe:['"cursed_staff","corrupted_staff"]),#=6,@=8,@=18e3'],
  KNe:['"cursed_staff","corrupted_staff"]),@=6,#=8,@=18e3'],
  Bz:['"cursed_staff","corrupted_staff"]),@=6,@=8,#=18e3'],
  h7:['.HASTE,@[@]??1.1,#,@,{label:"Inspire"'],
  g2:[',@=@(#,@(@,"valor_poet"));@.activeEffects'],
  l7:['"hyun_moo_spite_poet");return @(@,@,@)?(@.activeEffects?.set?.(@,{expiresAt:@+#,'],
  h4:['function #(@,@,@,@){@(@,@,@,@),@.curseMarkUntil='],
  y0e:['.length?@(@,@):@(@,@,@)}function #(@,@,@,@){@(@,@,@,@)}function '],
  T_:['return @.venomUntil=@+#,@.venomTickPct=']
};
function modernHelpers(source){
  const patterns=[
    '_lastProcAt=e,#(null,@(this),s.key),!0',
    '_lastProcAt=e,@(null,#(this),s.key),!0',
    't<e.readyAt||!#(this,o.chance)',
    'let m=@(#,e(h,"battle_chant_poet"));',
    'e(h,"battle_chant_poet"));h.activeEffects?.set?.(#,',
    'e(h,"rhyme_of_walsuk_poet");@(h,@.RHYME,@(#,b)'
  ];
  const helpers=patterns.map(pattern=>uniqueClientBinding(source,pattern));
  return helpers.every(Boolean)?helpers:null;
}
function discoverClientProfile(source){
  // Anchor at the damage counter so changes to healing before the credit are harmless.
  const damage=/recordDamage\(e,t\)\{[^{}]{0,400}?(?=this\.totalDamage\+=e\b)/g;
  const player=damage.exec(source);
  if(!player||damage.exec(source))return null;
  const modern=source.includes('(a,e,t=a?._scene?.time?.now??0){let s=Number(e)||0');
  const helpers=modern&&modernHelpers(source);
  if(modern&&!helpers)return null;
  const names=modern?{n:'a',a:'n'}:{};
  const bindings=modern?{...clientBindingPatterns,...modernBindings}:clientBindingPatterns;
  for(const [key,patterns] of Object.entries(bindings)){
    const found=new Set();
    for(const pattern of patterns){
      const name=uniqueClientBinding(source,pattern);
      if(name)found.add(name);
    }
    if(found.size!==1)return null;
    names[key]=found.values().next().value;
  }
  if(modern)return modernProfile(names,player[0],...helpers);
  const profile=mappedProfile(names,decemberSiteNames,build9f6SiteOverrides);
  return {...profile,site(probe){
    const site=profile.site(probe);
    return site.kind==='player'?{...site,prefix:player[0]}:site;
  }};
}
