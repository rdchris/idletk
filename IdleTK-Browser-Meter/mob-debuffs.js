// Lives in the game tab. Keep source information on the target, never on the weapon slot.
function createMobDebuffReader() {
  const sources = new WeakMap();
  const applications=new WeakMap(),defensive=new WeakMap(),robeWindows=new WeakMap(),leafWindows=new WeakMap();
  const rolling=new WeakMap();
  function roll(actor,key,state){
    rolling.set(actor,{key,slot:state===actor._procSlots[0]?'main':'bag',index:actor._procSlots.indexOf(state)});
  }
  function rollIndex(actor){
    return rolling.get(actor)?.index??-1;
  }
  function slotFor(actor,item){
    if(actor?._isRecruit)return 'recruit';
    const active=rolling.get(actor);
    if(active?.key===item)return active.slot;
    const def=defensive.get(actor);
    if((item==='musical_charm'||item==='ice_robes')&&def?.item===item)return def.slot;
    if(!Array.isArray(actor?._procSlots))return 'unknown';
    const keys=actor._procSlots.map(slot=>slot?.cfg?.key);
    const held=keys[0]===item,bag=keys.slice(1).includes(item);
    return held===bag?'unknown':held?'main':'bag';
  }
  function defensiveCast(actor,item,bag){
    if(item==='musical_charm'||item==='ice_robes')defensive.set(actor,{item,slot:bag?'bag':item==='ice_robes'?'armor':'helm'});
  }
  function bindRobes(actor){
    const window=actor.activeEffects?.get('robesSpite');
    if(window)robeWindows.set(window,slotFor(actor,'ice_robes'));
  }
  function damageSlot(actor,source){
    if(source==='proc:ice_robes')return robeWindows.get(actor.activeEffects?.get('robesSpite'))||'unknown';
    if(source==='proc:spectral_leaf')return slotFor(actor,'spectral_leaf');
    return '';
  }
  function bindLeaf(scene,actor,now){leafWindows.set(scene,{start:now,slot:slotFor(actor,'spectral_leaf')})}
  function recordEnd(groups,name,slot,end){
    const slots=groups[name]??={};
    slots[slot]=Math.max(slots[slot]||0,end);
  }
  const fields = Object.entries({
    sunderedUntil: 'Sunder', procRendUntil: 'Weapon armor break', bladeCurseUntil: 'Blade curse',
    mageCurseUntil: 'Mage curse', cursedUntil: 'Curse', _sleepUntil: 'Sleep', _holdUntil: 'Stun',
    _aweAmpUntil: 'Awe', fatigueUntil: 'Fatigue', _charmedUntil: 'Charm', _attackSlowUntil: 'Attack slow',
    blindedUntil: 'Blind', blindUntil: 'Blind', venomUntil: 'Venom', playerVenomUntil: 'Venom mark',
    tragedyUntil: 'Tragedy', _fellowTauntUntil: 'Taunt'
  });
  function mark(mob, field, source, end, slot) {
    if (!mob || !source || !Number.isFinite(end)) return;
    if (source.startsWith('skill:')) source = JSON.parse(source.slice(6))[0];
    let channels = sources.get(mob);
    if (!channels) sources.set(mob, channels = new Map());
    let effects = channels.get(field);
    if (!effects) channels.set(field, effects = new Map());
    effects.set(source, Math.max(effects.get(source) || 0, end));
    if(slot){
      let owned=applications.get(effects);
      if(!owned)applications.set(effects,owned=Object.create(null));
      recordEnd(owned,source,slot,end);
    }
  }
  function clear(mob, field) { sources.get(mob)?.delete(field); }
  function spreadVenom(from, to, now) {
    if (!(to.venomUntil > now)) clear(to, 'venomUntil');
    for (const [name, end] of sources.get(from)?.get('venomUntil') || []) {
      if (end > now) mark(to, 'venomUntil', name, Math.min(from.venomUntil, end));
    }
  }
  const skillBuffs = Object.entries({inspire:'Inspire',groupRises:'The Group Rises',rageBuff:'Rage',enchant:'Enchant',
    rampage:'Rampage',potence:'Potence',invincible:'Invincibility',employTroop:'Employ Troop',hardenBody:'Harden Body',
    fury:"Tiger's Fury",cunningBuff:"Baekho's Cunning",shadowFigure:'Shadow Figure',venomBlade:'Venom Blade'});
  const recruitBuffs = Object.entries({_ascentUntil:'Ascent',_berserkUntil:'Berserk',_stealthUntil:'Stealth',_venomUntil:'Venom',_immuneUntil:'Immunity'});
  // The player owns the group window. Do not infer it from a weapon hit,
  // floating text, or an unexpired timer left behind after unequipping.
  function luckyBreak(scene){
    const player=scene?.player,now=scene?.time?.now,end=player?._luckyUntil;
    return Number.isFinite(now)&&Number.isFinite(end)&&end>now&&player._vortexFx?.has?.('luck_amulet')?end:0;
  }
  function readBuffs(scene, now) {
    const player=scene.player;
    if(!player?.activeEffects?.get||!Array.isArray(scene._troopAllies))return;
    // Each entry is the latest expiry on any eligible party member. An explicit
    // zero establishes that this family was monitored even when nothing fired.
    const ends={do:0,swift_sword:0,bear_helm:0,ice_robes:0,baekhos_fang:0,spectral_leaf:0,wisdom_of_the_ages:0};
    const partyBuffEnds=Object.create(null),buffSlotEnds=Object.create(null);
    function markParty(name,end){
      if(Number.isFinite(end)&&end>now)partyBuffEnds[name]=Math.max(partyBuffEnds[name]||0,end);
    }
    function mark(family,end){
      if(Number.isFinite(end)&&end>now){
        ends[family]=Math.max(ends[family],end);
        markParty(family,end);
      }
    }
    if(player._vortexFx?.has?.('luck_amulet')){
      ends.luck_amulet=luckyBreak(scene);
      markParty('Lucky break',ends.luck_amulet);
    }
    const recruits=scene._troopAllies.filter(a=>a?._isRecruit&&a._alive);
    const actors=player.alive?[player,...recruits]:recruits;
    for(const actor of actors){
      const effects=actor===player?player.activeEffects:actor._recruitEffects;
      const sanctuary=effects?.get('seaBreezeSanctuary');
      if(sanctuary?.label==='Sacred Verse')mark('swift_sword',sanctuary.expiresAt);
      else if(sanctuary?.label==="Bear's Hide")mark('bear_helm',sanctuary.expiresAt);
      else if(sanctuary)markParty(sanctuary.label||'Sanctuary',sanctuary.expiresAt);
      for(const [key,label] of skillBuffs){
        const effect=effects?.get(key);
        if(effect)markParty(effect.label||label,effect.expiresAt);
      }
      if(actor!==player)for(const [field,label] of recruitBuffs){
        if(field!=='_stealthUntil'||!actor._stealthIsVanish)markParty(label,actor[field]);
      }
      const robes=effects?.get('robesSpite');
      mark('ice_robes',robes?.expiresAt);
      if(robes?.expiresAt>now)recordEnd(buffSlotEnds,'ice_robes',robeWindows.get(robes)||'unknown',robes.expiresAt);
      if(actor===player&&actor.invisible&&actor._invisLabel==='Vanish')mark('do',actor._invisibleUntil);
      if(actor!==player&&actor._stealthIsVanish)mark('do',actor._stealthUntil);
    }
    if(player.alive){
      mark('wisdom_of_the_ages',player._enlightenedUntil);
      mark('baekhos_fang',player.activeEffects.get('fangRampage')?.expiresAt);
      for(const [index,slot] of (player._procSlots||[]).entries()){
        if(slot?.key==='spectral_leaf'&&slot.leafCharges>0&&slot.leafUntil>now){
          mark('spectral_leaf',slot.leafUntil);
          recordEnd(buffSlotEnds,'spectral_leaf',index?'bag':'main',slot.leafUntil);
        }
      }
    }
    const pour=player.activeEffects.get('retributionPour');
    if(pour?.pour>0&&pour.hits>0&&recruits.some(a=>(a._pourWindowAt===pour.startedAt?a._pourSpent||0:0)<pour.hits)){
      markParty('Retribution',pour.expiresAt);
    }
    const leaf=player.activeEffects.get('spectralLeafPour');
    if(leaf?.pour>0&&leaf.hits>0&&recruits.some(a=>(a._leafWindowAt===leaf.startedAt?a._leafSpent||0:0)<leaf.hits)){
      mark('spectral_leaf',leaf.expiresAt);
      const owner=leafWindows.get(scene);
      if(leaf.expiresAt>now)recordEnd(buffSlotEnds,'spectral_leaf',owner?.start===leaf.startedAt?owner.slot:'unknown',leaf.expiresAt);
    }
    return {buffEnds:ends,partyBuffEnds,buffSlotEnds};
  }
  function read(scene) {
    const now = scene?.time?.now;
    if (!Number.isFinite(now) || !scene._mapId || scene._mapLoadFailed || !Array.isArray(scene.monsters)) return null;
    const ends = Object.create(null),slotEnds=Object.create(null);
    let anyUntil = now;
    function include(name, end) {
      ends[name] = Math.max(ends[name] || 0, end);
      anyUntil = Math.max(anyUntil, end);
    }
    function includeOwned(effects,name,end){
      const slots=applications.get(effects)?.[name];
      if(slots)for(const [slot,expiry] of Object.entries(slots))if(expiry>now)recordEnd(slotEnds,name,slot,Math.min(end,expiry));
    }
    for (const mob of scene.monsters) {
      if (!mob?.alive || !(mob.currentHp > 0)) continue;
      const channels = sources.get(mob);
      for (const [field, fallback] of fields) {
        const end = mob[field];
        if (!(end > now) || !Number.isFinite(end)) { channels?.delete(field); continue; }
        if (field === '_fellowTauntUntil' && !mob._fellowTauntBy?._alive) continue;
        anyUntil = Math.max(anyUntil, end);
        let named = false;
        for (const [name, until] of channels?.get(field) || []) {
          if (until > now) { include(name, Math.min(until, end)); includeOwned(channels.get(field),name,Math.min(until,end)); named = true; }
        }
        if (field === 'sunderedUntil' && mob._enchantSunder?.leftUntil === end && mob._enchantSunder.leftAc === mob.sunderedAc) {
          include('Enchant sunder', end); named = true;
        }
        if (!named) include(fallback, end);
      }
      if (mob._stunnedUntil > Math.max(now, mob._holdUntil || 0, mob._sleepUntil || 0)) include('Stun', mob._stunnedUntil);
      // These two weapon riders schedule damage ticks on this specific living target.
      const scheduled=channels?.get('scheduled');
      for (const [name, until] of scheduled || []) if (until > now) {include(name,until);includeOwned(scheduled,name,until)}
    }
    return {room: scene._mapId + '|' + (scene._sentryRoomTick ? scene._sentryReturnMapId || 'Sentry' : ''), now, ends, anyUntil, slotEnds,
      ...readBuffs(scene,now)};
  }
  return {luckyBreak,mark, clear, spreadVenom, read,slotFor,roll,rollIndex,endRoll:a=>rolling.delete(a),defensiveCast,bindRobes,damageSlot,bindLeaf};
}

// Resolve the extra applications from the weapon's own routine. Only its local
// timer names vary across the supported clients. Unrecognized riders still show
// their native status if the client exposes a timer.
function weaponDebuffSites(source) {
  const sites = [];
  function site(weapon, kind, pattern, action) {
    const start = source.indexOf(weapon + ':{label:');
    if (start < 0) return;
    const end = source.indexOf('}},', start);
    if (end < 0) return;
    const match = pattern.exec(source.slice(start, end));
    if (!match) return;
    const anchor = match.groups.anchor, index = start + match.index + match[0].lastIndexOf(anchor);
    const prefix = source.slice(index - 100, index);
    sites.push({kind: 'debuff-' + kind, resolved: true, prefix, anchor, action: action(match.groups)});
  }
  const modern=source.includes('o.onSwingLanded?.(this,t,n,a,e)');
  const actor=modern?'s':source.includes('o.onSwingLanded?.(this,t,n,s,e)')?'a':'n';
  const onSwing=modern?'o.onSwingLanded?.(this,t,n,a,e)':actor==='a'?'o.onSwingLanded?.(this,t,n,s,e)':'o.onSwingLanded?.(this,t,a,s,e)';
  if(source.includes(onSwing)&&source.indexOf(onSwing)===source.lastIndexOf(onSwing)){
    sites.push({kind:'weapon-slot-start',resolved:true,prefix:'',anchor:onSwing,action:'tracker.debuffs.roll(this,o.key,e)'});
  }
  const defensive=/_runDefProc\(e,t\)\{let [sa]=[\w$]+\.enter\(`proc:\$\{e\.key\}`\);try\{return (e\.run\(t\))/.exec(source);
  if(defensive)sites.push({kind:'defensive-slot',resolved:true,prefix:defensive[0].slice(0,-defensive[1].length),anchor:defensive[1],
    action:'tracker.debuffs.defensiveCast(this,e.key,!!t.state)'});
  site('ice_robes','robes-window',/label:"Hyun Moo Spite"\}\),(?<anchor>[\w$]+\([sa],this\.fxId,(?<owner>[ans])\))/,
    ({owner})=>"tracker.debuffs.bindRobes("+owner+")");
  for (const weapon of ['sea_witchs_blade', 'cyclone_robes']) {
    site(weapon, weapon, /(?<anchor>(?<mob>\w+)\.slowAttacks\?\.\(t,(?<duration>[\w$]+),\w+\))/,
      ({mob,duration}) => `if(!${mob}.type?.isDummy)tracker.debuffs.mark(${mob},'_attackSlowUntil','${weapon}',t+${duration})`);
  }
  site('faerie_light', 'flare', /(?<anchor>t\.blindedUntil=Math\.max\(t\.blindedUntil\?\?0,(?<clock>[sa])\+(?<duration>[\w$]+)\))/,
    ({duration,clock}) => `tracker.debuffs.mark(t,'blindedUntil','faerie_light',${clock}+${duration})`);
  site('midnight_cutlass', 'tragedy', /(?<anchor>(?<victim>[ir])\.tragedyUntil=Math\.max\(Number\(\k<victim>\.tragedyUntil\)\|\|0,t\+(?<duration>[\w$]+)\))/,
    ({duration,victim}) => `tracker.debuffs.mark(${victim},'tragedyUntil','midnight_cutlass',t+${duration})`);
  site('chung_ryong_casque', 'endear', /(?<anchor>[an]\.showFloatingText\?\.\((?<point>[ir])\.x,\k<point>\.floatY,"Endeared")/,
    () => "tracker.debuffs.mark(o,'_charmedUntil','chung_ryong_casque',o._charmedUntil)");
  site('destiny_spear', 'pin', /if\((?<mob>\w+)\.stun\?\.\(t,(?<duration>[\w$]+),13417352\)\)[an]\+\+,(?<anchor>e\.showFloatingText\?\.\(\w+\.x,\w+\.floatY,"PINNED!")/,
    ({mob,duration}) => `tracker.debuffs.mark(${mob},'_holdUntil','Spear Trap · Pin',t+${duration},tracker.debuffs.slotFor(${actor},'destiny_spear'))`);
  for (const [weapon, name, clock] of [['destiny_spear','Spear Trap · Bleed','t'], ['staff_of_elements','Sect Zap · Drench',modern?'a':'s']]) {
    site(weapon, weapon + '-ticks', /(?<anchor>e\.time\.delayedCall\((?<delay>[\w$]+\*[\w$]+),\(\)=>\{if\(!(?<mob>\w+)\.alive\)return)/,
      ({mob,delay}) => `tracker.debuffs.mark(${mob},'scheduled','${name}',${clock}+${delay},tracker.debuffs.slotFor(${actor},'${weapon}'))`);
  }
  const spread = 'o.venomUntil=Math.max(Number(o.venomUntil)||0,'+actor+'.venomUntil)';
  if (source.includes(spread) && source.indexOf(spread) === source.lastIndexOf(spread)) {
    sites.push({kind:'debuff-venom-spread', resolved:true, prefix:'', anchor:spread,
      action:'tracker.debuffs.spreadVenom('+actor+',o,t)'});
  }
  return sites;
}

let debuffPollBusy = false;
async function pollMobDebuffs() {
  if (!ready || !activeCave || !context || debuffPollBusy) return;
  debuffPollBusy = true;
  const segment = segmentId, epoch = roomEpoch, token = generation;
  try {
    const expression = '(()=>{const t=globalThis[' + JSON.stringify(tag) + '],s=t?.scene?.();return s?.sys.isActive()?t.debuffs.read(s):null})()';
    const result = await cmd('Runtime.evaluate', {expression, returnByValue:true});
    if (token === generation && segment === segmentId && epoch === roomEpoch) {
      recordMobDebuffFrame(result.result?.value, elapsed());
    }
  } catch {
    if (segment === segmentId) previousDebuffFrame = null;
  } finally { debuffPollBusy = false; }
}
setInterval(pollMobDebuffs, 250);
