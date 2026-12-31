// Bootstrap once in the active GameScene. The observer retains its own accessors only.
let roomEpoch=0,sceneProbeId='',pollBusy=false,caveMaps=new Map(),roomNames=new Map(),caveTitles=new Map(),sentryMaps=new Map();
const sceneProbe={kind:'scene-ready',prefix:'update(e,t){if(!this._mapLoadFailed)try{',anchor:'let s=this.time.now',action:''};
// Resolve the physical map first. A sentry return destination can remain on the
// scene after travel, including on the Mythic Nexus exterior.
function gameRoomInfo(scene,rooms,caves,familyOf){
  const id=scene._mapId;
  if(!id)return null;
  const map=rooms[id];
  if(map?.towerMap)return {cave:'tiger_palace',title:'Tiger Palace',name:map.zoneName,sentry:false};
  const parent=map?.sentryRoom?(map.sentryRoomFor||scene._sentryReturnMapId):null;
  let system=map?.caveSystem||rooms[parent]?.caveSystem;
  if(!system&&!map?.safe){
    system=Object.keys(caves).find(key=>caves[key].maps?.includes(id)||caves[key].sentryRoomId===id);
  }
  const outside=!system||['hub','field'].includes(caves[system]?.caveType);
  if(outside)return {cave:'',title:'',name:map?.zoneName};
  const base=familyOf(system),active=scene._activeCaveSysKey?.(system,id)||system;
  const tier=familyOf(active);
  const title=caves[system]?.name||system.replaceAll('_',' ');
  let cycleStops=null;
  const rank=Number(scene.player?.threadPerks?.mythic_carousel)||0;
  if(scene.caveCycleEnabled && rank>0 && tier && Array.isArray(scene.caveCarouselStops)){
    const stops=[];
    for(const stop of scene.caveCarouselStops){
      if(!stop || !/^[a-z]+$/.test(stop.family) || !Number.isInteger(stop.tier) || stop.tier<1 || stop.tier>9 ||
          stops.some(s=>s.family===stop.family && s.tier===stop.tier))continue;
      const baseSystem=stop.tier===1 && Object.keys(caves).find(key=>{
        const parsed=familyOf(key);
        return parsed?.family===stop.family && parsed.tier===1;
      });
      const zone=stop.tier===1 ? caves[baseSystem]?.zoneKey : scene._tierZoneKey?.(stop.family,stop.tier);
      stops.push({family:stop.family,tier:stop.tier,label:scene.carouselStopLabel?.(stop)||stop.family+' '+stop.tier,zone});
      if(stops.length>=Math.min(rank,5)+1)break;
    }
    if(stops.length>1 && stops.some(s=>s.family===tier.family && s.tier===tier.tier))cycleStops=stops;
  }
  return {cycleStops,cave:base?.family||system,sentry:!!map?.sentryRoom||caves[system]?.sentryRoomId===id,
    title:tier&&tier.family===base?.family?title.replace(/\s*\d+$/,'')+' '+tier.tier:title,
    name:scene._displayRoomName?.(id)||map?.zoneName};
}
// Emit the boundary from scene setup itself, even if the player returns before the next poll.
// These catalog lookups also resolve upgraded and rare equipment, independently of a recruit's armed proc slot.
function checkEquippedWeapon(scene,actor,record,procFor,passiveFor,bladeFor,familyOf,clanFloorFor,recruitBaseFor){
  const player=scene.player;
  const instance=actor===player?player.equipment?.[0]:null;
  const held=instance?player.itemDefinitionForInstance?.(instance):null;
  const id=piece=>typeof piece==='string'?piece:piece?.identifier;
  const item=actor===player?(id(instance)||held?.identifier):
    id(record?.gearIds?.weapon)||id(player.clanMembers?.find(member=>member.name===actor.name)?.equipment?.weapon)||record?.legendaryId;
  if(!item)return null;
  const def=held||scene.inventorySystem?.getByIdentifier?.(item);
  const proc=procFor(def),passive=passiveFor(def),blade=bladeFor(def);
  const effect=proc||passive||blade;
  const check={item,rarity:def?.rarityClass||'',key:effect?.key||(blade?familyOf(def.identifier):''),
    label:effect?.label||'',passive:!!passive&&!proc};
  if(actor!==player && record) {
    const gear={...record.gearIds};
    // A default recruit can wear an appearance-derived piece without an inventory ID.
    for(const [slot,part] of [['armor','body'],['shield','shield'],['weapon','weapon']]){
      if(!gear[slot] && record.appearance?.[part])gear[slot]=record.appearance[part];
    }
    check.trialRecruit={gear,clan:record.clanSession===true};
  }
  if(!held)return check;
  // Remove just this card and its sockets from the current pool, keeping the meal and other gear fixed.
  const gear=Object.values(player.equipment).filter(Boolean).map(piece=>player.itemDefinitionForInstance(piece));
  if(Number.isFinite(player.baseStats?.maxMana)&&player.maxMana>0&&gear.every(Boolean)){
    const flat=gear.reduce((n,g)=>n+(g.mana||0),player.baseStats.maxMana);
    const pct=gear.reduce((n,g)=>n+(g.manaPct||0),0);
    const socketPct={crafted_white_amber:3,well_crafted_white_amber:6,crafted_yellow_amber:5,well_crafted_yellow_amber:10};
    const sockets=(instance.work?.sockets||[]).reduce((n,gem)=>n+(socketPct[gem]||0),0);
    const allSockets=player._socketManaPctRaw??0;
    const factor=(n,cap)=>1+Math.max(0,Math.min(n,cap))/100;
    if(flat>0&&allSockets>=sockets){
      const retained=(flat-(held.mana||0))/flat*factor(pct-(held.manaPct||0),5)/factor(pct,5)*
        factor(allSockets-sockets,15)/factor(allSockets,15);
      check.equippedItemMana=Math.round(player.maxMana*(1-retained));
    }
  }
  const levels=player.classData?.levels;
  const natural=levels?.[Math.min(player.level,levels.length)-1]?.stats?.mana;
  if(Number.isFinite(natural)&&clanFloorFor){
    const base=Math.max(player.maxMana,natural*3.33);
    const valor=base>0&&recruitBaseFor?recruitBaseFor(player)/base:1;
    if(valor>0)check.recruitManaFloor=Math.max(natural*3.33,clanFloorFor(player,0)/valor);
  }
  return check;
}
const weaponReader='(scene,actor)=>('+checkEquippedWeapon.toString()+')(scene,actor,actor===scene.player?null:ou(actor.name),Fr,Bm,n7,ts,X7,D1)';
function readXpBar(player,system){
  const level=player.level;
  if(!Number.isFinite(level)||level<1||!Number.isFinite(player.xp))return null;
  const bottom=level>1&&level<99?system.xpThreshold(level-1,player.classData):0;
  const top=level>=99?system.xpCap(player):system.xpThreshold(level,player.classData);
  const size=top-bottom;
  if(!Number.isFinite(size)||size<=0)return null;
  return {size,remaining:Math.min(size,Math.max(0,top-player.xp))};
}
const xpBarReader='player=>('+readXpBar.toString()+')(player,pt)';
const trialGearReader=typeof readTrialGear==='function'?'('+readTrialGear.toString()+')':'null';
const roomProbe={kind:'room-ready',prefix:'s("remaining scene setup"),',anchor:'a(this._mapId)',when:'this.player',args:'JSON.stringify(('+readHuntState.toString()+').call(this,'+weaponReader+','+xpBarReader+',null,null,'+trialGearReader+')),JSON.stringify({...('+gameRoomInfo.toString()+')(this,ke,Oe,en),palace:tracker.palace(this,null,true)})'};
function receiveRoom(observed,info){
  if(!observed||observed.room==='|')return;
  const player=observed.roster[0];
  if(typeof live!=='undefined')live.vortex=observed.vortex;
  if(player?.role==='Player'||player?.name?.toLowerCase()==='sonia'){
    // The new client supplies exact active definitions. Older builds can leave editions ambiguous.
    player.bagReading=observed.bagsKnown?JSON.stringify(observed.bagItems??observed.bags.map(key=>{
      const family=tierFamily(key),matches=observed.bagInventory.filter(item=>tierFamily(item)===family);
      return matches.length===1?matches[0]:key;
    })):null;
  }
  if(info){
    const id=observed.room.split('|')[0];
    if(context===observed.room && caveTitles.get(id) && info.title && caveTitles.get(id)!==info.title){
      observeBoundary(observed.room,observed.stamp,elapsed(),info);
      if(context===observed.room)rotateSegment(elapsed());
    }
    if(typeof info.sentry==='boolean')sentryMaps.set(id,info.sentry);
    caveMaps.set(id,info.cave);roomNames.set(id,info.name);caveTitles.set(id,info.title);
  }
  observed.wayfareTracked=plan.sites.some(s=>s.kind==='wayfare-cast');
  journalState(observed,info);syncLiveRoster(observed.roster);
  if(typeof observePalaceRoom==='function')observePalaceRoom(info,observed.roster);
  if(activeCave && globalThis.localStorage)rememberBestHuntReference(huntId,observed.room,currentCaveTitle(),observed);
  if(activeCave && typeof observeTrialFrame==='function'){
    const time=elapsed(),totals=sentryPartyTotals(time);
    if(typeof effectiveValue==='function')totals.effective=sentryPartyTotals(time,true).damage;
    observeTrialFrame(observed,info,huntId,roomEpoch,time,totals);
  }
  captureCaveArt(observed.room,info);
}
function currentCaveTitle(){
  return caveTitles.get(context.split('|')[0])||activeCave;
}
async function withGameScene(reader,options=null){
  const expression='(()=>{const tracker=globalThis['+JSON.stringify(tag)+'],scene=tracker?.scene?.();return scene?.player&&scene.sys.isActive()?('+
    reader.toString()+').call(scene,tracker.weaponInfo,'+JSON.stringify(options)+',tracker.prepareEmoteAtlas):null})()';
  const data=await cmd('Runtime.evaluate',{expression,returnByValue:true});
  if(data.exceptionDetails)throw Error('Scene read unavailable');
  return data.result?.value;
}
// Use the same unlock test and character-scoped preference as the game's auto-claim path.
function wakingEyeBinding(source){
  const pattern=/([\w$]+)\.sentryAutoClickUnlocked\(this\.player\)&&([\w$]+)\(\)&&this\._sentryNpc===/g;
  const match=pattern.exec(source);
  return match&&!pattern.exec(source)?
    'tracker.readWakingEye=p=>'+match[1]+'.sentryAutoClickUnlocked(p)?('+match[2]+'()?"on":"off"):"locked";':'';
}
function readHuntState(weaponInfo,xpBarFor,charmBalanceFor,mealSupplyFor,trialGearFor,readWakingEye){
  const scene=this;
  if(!scene)return null;
  const p=scene.player,actors=[p,...(scene._troopAllies||[]).filter(a=>a._isRecruit)];
  // The game scopes the ordered rules to player.baseClass and migrates an older single-mode setting.
  function readTargetRules(){
    const suffix=typeof p.baseClass==='string'&&p.baseClass?'::'+p.baseClass.toLowerCase():'';
    const allowed=['boss','highest','lowest','marked','quest'];
    try{
      const stored=localStorage.getItem('tk_target_priority_rules'+suffix);
      if(stored!==null){
        const rules=JSON.parse(stored);
        if(Array.isArray(rules)&&rules.every(rule=>allowed.includes(rule)))return [...new Set(rules)];
        return;
      }
      const single=localStorage.getItem('tk_target_priority'+suffix)??localStorage.getItem('tk_target_priority');
      if(single===null||single==='nearest')return [];
      if(allowed.includes(single))return [single];
    }catch{/* An unreadable preference cannot establish a targeting order. */}
  }
  const slots=Array.isArray(p._procSlots)?p._procSlots.slice(1):null;
  const bags=(slots||[]).map(slot=>slot?.cfg?.key).filter(Boolean);
  const bagsKnown=slots!==null&&slots.every(slot=>!slot||typeof slot.cfg?.key==='string'&&slot.cfg.key.length>0);
  let activeRelics;
  try{
    const selected=p._bagBoonLegendaries?.();
    if(Array.isArray(selected))activeRelics=selected;
  }catch{/* Other capture readings are still available during an inventory refresh. */}
  const exactWeapons=activeRelics?.filter(relic=>relic?.wproc);
  const bagItems=bagsKnown&&exactWeapons?.length===bags.length&&exactWeapons.every((relic,index)=>
    relic.wproc.key===bags[index]&&typeof relic.def?.identifier==='string'&&relic.def.identifier.length>0)?
    exactWeapons.map(relic=>relic.def.identifier):null;
  const exactRelics=activeRelics?.every(relic=>typeof relic?.def?.identifier==='string'&&relic.def.identifier)?
    activeRelics.map(relic=>relic.def.identifier):null;
  const bagInventory=bags.length&&Array.isArray(p.inventory)?
    [...new Set(p.inventory.map(item=>item?.identifier).filter(id=>typeof id==='string'))]:[];
  const roster=actors.map(a=>{
      // Undefined means unreadable. Only a confirmed empty slot should return null.
      let check;
      try{check=weaponInfo?.(scene,a)}catch{/* Keep polling the roster and its portraits. */}
      const equipped=a===p?p.equipment?.[0]:p.clanMembers?.find(m=>m.name===a.name)?.equipment?.weapon;
      return {name:a.name,role:a===p?'Player':a.classId,kit:a===p?undefined:(a._kit||[]).filter(k=>!a._kitDisabled?.has(k.id)).map(k=>k.label).join(' / '),
        item:check?.item||(typeof equipped==='string'?equipped:equipped?.identifier),
        weaponCheck:check,activeProc:a._weaponProc?.key||'',effect:a._weaponProc?.key||a._weaponPassive?.key||''};
  });
  // Weapon procs skip defensive relics. Preserve physical bag numbering.
  if(bagItems)roster[0].weaponBags=exactWeapons.map(relic=>({
    key:relic.wproc.key,position:activeRelics.indexOf(relic)+1,item:relic.def.identifier
  }));
  // Append passive relics after proc slots so roll indices remain unchanged.
  if(bagItems)for(const relic of activeRelics){
    if(!relic.wproc&&relic.wpass?.key&&relic.def?.identifier)roster[0].weaponBags.push({
      key:relic.wpass.key,position:activeRelics.indexOf(relic)+1,item:relic.def.identifier});
  }
  const defensiveSlots={};
  for(const [slot,proc] of [['armor',p._armorProc],['helm',p._helmProc],
    ...[...(p._bagArmorProcs||[]),...(p._bagHelmProcs||[])].map(s=>['bag',s?.cfg])]){
    if(['ice_robes','musical_charm'].includes(proc?.key))(defensiveSlots[proc.key]??=[]).push(slot);
  }
  roster[0].defensiveSlots=defensiveSlots;
  const autocasts=[...(scene._autocastState||[])].filter(([,v])=>v.enabled).map(([k,v])=>
    k==='wayfare_poet'?[k,v.rank,Math.min(p.skillRanks?.get(k)||1,v.castRank??6)]:[k,v.rank]).sort();
  const control=JSON.stringify([bagItems??bags,autocasts,
    roster.map(a=>[a.name,a.item,(a.kit||'').split(' / ').filter(Boolean).sort()]).sort()]);
  // Pair held swaps across resulting pool totals while keeping other equipment and the build fixed.
  const equipment=Object.entries(p.equipment||{}).filter(([slot,item])=>slot!=='0'&&item&&item.identifier!=='immortality_charm_pp')
    .map(([slot,item])=>[slot,item.identifier,item.work??null]);
  const heldControl=JSON.stringify([p.baseStats?.maxHp,p.baseStats?.maxMana,p.level,equipment,exactRelics??bags,autocasts]);
  let targetFrame;
  if (actors.length===4 && /^TK06025[0-8]$/i.test(scene._mapId) && Array.isArray(scene.monsters)) {
    const now=scene.time?.now || 0, active=p.questProgress?.active;
    const catalog=scene.cache?.json?.get?.('quests');
    const defs=Array.isArray(catalog)?catalog:catalog?.quests;
    const needed=new Set();
    let known=!!active;
    for (const [id,progress] of Object.entries(active || {})) {
      const def=Array.isArray(defs)?defs.find(q=>q.id===id):defs?.[id];
      if(!def?.objective){known=false;continue}
      const obj=def.objective;
      if(['kill','boss'].includes(obj.type) && (progress?.progress||0)<(obj.count||1))needed.add(obj.type+'|'+obj.target);
    }
    const mobs=scene.monsters.filter(m=>m?.alive && m.currentHp>0 && Number.isFinite(m.gridCol) && Number.isFinite(m.gridRow));
    if(mobs.length<=64 && actors.every(a=>Number.isFinite(a.gridCol)&&Number.isFinite(a.gridRow))) {
      targetFrame={actors:actors.map(a=>[a.gridCol,a.gridRow,a._dir||'',a.name]),questKnown:known,
        mobs:mobs.map(m=>[m.gridCol,m.gridRow,m.currentHp,!!m.type?.isBoss,
          m.venomUntil>now||m.sunderedUntil>now||m.mageCurseUntil>now,
          needed.has('kill|'+m.type?.identifier)||!!m.type?.isBoss&&needed.has('boss|'+m.type?.identifier)])};
    }
  }
  function inventoryFoods(){
    if(!Array.isArray(p.inventory))return {manaFoods:null,vitaFoods:null};
    const mana=new Map(),vita=new Map();
    const canReadVita=typeof p._autoConsumeKind==='function';
    for(const item of p.inventory){
      if(!item)continue;
      const def=p.itemDefinitionForInstance?.(item)??(item.master_type?item:null);
      if(!def)return {manaFoods:null,vitaFoods:null};
      const kind=p._autoConsumeKind?.(def);
      const foods=kind==='hp'?vita:kind==='mana'||def.master_type==='mana'?mana:null;
      if(!foods)continue;
      const id=def.identifier||item.identifier;
      const count=item.amount??1;
      if(!id||!Number.isSafeInteger(count)||count<0)return {manaFoods:null,vitaFoods:null};
      if(!count)continue;
      const food=foods.get(id);
      if(food)food.count+=count;
      else foods.set(id,{id,name:def.name||item.name||id.replaceAll('_',' '),count,
        ...(kind==='hp'&&{enabled:!!p.isAutoEatEnabled?.(id)})});
    }
    const byName=(a,b)=>a.name.localeCompare(b.name);
    return {manaFoods:[...mana.values()].sort(byName),vitaFoods:canReadVita?[...vita.values()].sort(byName):null};
  }
  const targetRules=readTargetRules();
  let trialGear=null;
  try{trialGear=trialGearFor?.(scene,actors,roster,autocasts,targetRules,exactRelics)??null}catch{/* Unread equipment excludes this hunt from exact matches. */}
  const partyMode=trialGear?.mode??(roster.some(member=>member.weaponCheck?.trialRecruit?.clan===true)?'Clan hunt':undefined);
  for(const member of roster)if(member.weaponCheck)delete member.weaponCheck.trialRecruit;
  const skills=p.knownSpells?.has && scene._autocastState ? [...scene._autocastState]
    .filter(([id,state])=>p.knownSpells.has(id)&&state?.unlocked&&typeof state.enabled==='boolean')
    .map(([id,state])=>{
      const effectId=scene._spellDefs?.get(id)?.cast?.effectId;
      return {id,auto:state.enabled,effectId:Number.isInteger(effectId)?effectId:null};
    }) : null;
  const totem=p.threadPerks?.auto_ultimate>0 && typeof p.wakingTotemOff==='boolean' ?
    {on:!p.wakingTotemOff,role:p.baseClass} : null;
  const huntSettings={eye:readWakingEye?.(p)??'unknown',cycle:scene.caveCycleEnabled,
    sentry:scene.caveCycleWaitForSentry,boss:scene.caveCycleStopForBoss,
    immortal:scene.caveCycleWaitForImmortal,chest:scene.caveCycleWaitForChest};
  const vortex={effects:Array.from(p._vortexFx||[]),armor:p._ownArmor??p.armor,
    ready:(scene.time?.now??0)>=(p._heartReadyAt??0),mana:p.maxMana,vita:p.maxHp};
  if([p._weaponProc?.key,...bags].includes('ceremonial_blade'))vortex.effects.push('ceremonial_blade');
  return {vortex,timerReminders:{skills,totem,huntSettings},targetRules,trialGear,partyMode,trialRemaining:scene.sentryTimeRemaining,...inventoryFoods(),mealSupply:mealSupplyFor?.(p),roster,bags,bagsKnown,bagInventory,bagItems,control,heldControl,targetFrame,rawWill:p._preCapStats?.will,maxVita:p.maxHp,expCharms:charmBalanceFor?.(p),xpBar:xpBarFor?.(p),name:p.name,level:p.level,ascension:p.ascensionCount,current:p.mana,max:p.maxMana,stamp:scene._sentryRoomTick?scene._sentryDeadlineWall||0:0,
    room:String(scene._mapId||'')+'|'+String(scene._sentryRoomTick?(scene._sentryReturnMapId||'Sentry'):'')};
}
let vortexCatalogGeneration;
async function pollHunt(){
  if(!ready||pollBusy)return;pollBusy=true;
  const token=generation,hunt=huntId;
  try{
    const priorRoom=context,priorEpoch=roomEpoch;
    const tracker='globalThis['+JSON.stringify(tag)+']';
    const catalog=typeof vortexCatalogIds==='function'&&vortexCatalogGeneration!==token?
      '('+readVortexMana.toString()+')(s,'+JSON.stringify(vortexCatalogIds())+')':'null';
    const expression='(()=>{const t='+tracker+',s=t?.scene?.();if(!s?.player||!s.sys.isActive()||s._mapLoadFailed)return null;return [('+readHuntState.toString()+').call(s,t.weaponInfo,t.xpBarFor,('+readExpCharms.toString()+'),t.mealSupplyFor,'+trialGearReader+',t.readWakingEye),{...t.roomInfo(s),palace:t.palace(s,null,true)},t.readCrafters?.(s),t.xpCharmBonusFor?.(s.player),'+cooldownPollExpression()+','+catalog+']})()';
    const result=await cmd('Runtime.evaluate',{expression,returnByValue:true});
    const observation=result.result?.value;
    if(token!==generation)return;
    const [character,location,crafters,charmBonus,cooldowns,vortexMana]=observation || [];
    if(!observation)return;
    if(vortexMana&&Object.keys(vortexMana).length){
      vortexCatalogGeneration=token;
      try{localStorage.setItem(vortexManaKey,JSON.stringify(vortexMana))}catch{}
    }
    observeAutoSkills(character?.timerReminders,token);
    timerReading=character ? {generation:token,at:crafters?.at ?? Date.now(),jobs:crafters?.jobs,cooldowns,
      eye:character.timerReminders?.huntSettings?.eye,xpBar:character.xpBar,cave:location?.cave,charmBonus} : null;
    if(sceneProbeId){
      const id=sceneProbeId;sceneProbeId='';
      await cmd('Debugger.removeBreakpoint',{breakpointId:id}).catch(()=>{});
    }
    if(token===generation&&hunt===huntId&&context===priorRoom&&roomEpoch===priorEpoch)receiveRoom(character,location);
  }catch{/* A scene may be unavailable during loading. The next poll retries. */}
  finally{pollBusy=false}
}
setInterval(pollHunt,2000);
