// Bootstrap once in the active GameScene. The observer retains its own accessors only.
let roomEpoch=0,sceneProbeId='',pollBusy=false,caveMaps=new Map(),roomNames=new Map(),caveTitles=new Map(),sentryMaps=new Set();
const sceneProbe={kind:'scene-ready',prefix:'update(e,t){if(!this._mapLoadFailed)try{',anchor:'let s=this.time.now',action:''};
// Resolve the physical map first. A sentry return destination can remain on the
// scene after travel, including on the Mythic Nexus exterior.
function gameRoomInfo(scene,rooms,caves,familyOf){
  const id=scene._mapId;
  if(!id)return null;
  const map=rooms[id];
  if(map?.towerMap)return {cave:'tiger_palace',title:'Tiger Palace',name:map.zoneName};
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
  return {cave:base?.family||system,sentry:!!map?.sentryRoom||caves[system]?.sentryRoomId===id,
    title:tier&&tier.family===base?.family?title.replace(/\s*\d+$/,'')+' '+tier.tier:title,
    name:scene._displayRoomName?.(id)||map?.zoneName};
}
// Emit the boundary from scene setup itself, even if the player returns before the next poll.
// These catalog lookups also resolve upgraded and rare equipment, independently of a recruit's armed proc slot.
function checkEquippedWeapon(scene,actor,record,procFor,passiveFor,bladeFor,familyOf){
  const player=scene.player;
  const instance=actor===player?player.equipment?.[0]:null;
  const held=instance?player.itemDefinitionForInstance?.(instance):null;
  const item=actor===player?(instance?.identifier||held?.identifier):
    record?.gearIds?.weapon||player.clanMembers?.find(member=>member.name===actor.name)?.equipment?.weapon||record?.legendaryId;
  if(!item)return null;
  const def=held||scene.inventorySystem?.getByIdentifier?.(item);
  const proc=procFor(def),passive=passiveFor(def),blade=bladeFor(def);
  const effect=proc||passive||blade;
  return {item,rarity:def?.rarityClass||'',key:effect?.key||(blade?familyOf(def.identifier):''),
    label:effect?.label||'',passive:!!passive&&!proc};
}
const weaponReader='(scene,actor)=>('+checkEquippedWeapon.toString()+')(scene,actor,actor===scene.player?null:ou(actor.name),Fr,Bm,n7,ts)';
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
const roomProbe={kind:'room-ready',prefix:'s("remaining scene setup"),',anchor:'a(this._mapId)',when:'this.player',args:'JSON.stringify(('+readHuntState.toString()+').call(this,'+weaponReader+','+xpBarReader+')),JSON.stringify(('+gameRoomInfo.toString()+')(this,ke,Oe,en))'};
function receiveRoom(observed,info){
  if(!observed||observed.room==='|')return;
  if(info){
    const id=observed.room.split('|')[0];
    if(context===observed.room&&caveTitles.get(id)&&info.title&&caveTitles.get(id)!==info.title)rotateSegment(elapsed());
    if(info.sentry)sentryMaps.add(id);
    caveMaps.set(id,info.cave);roomNames.set(id,info.name);caveTitles.set(id,info.title);
  }
  journalState(observed);if(activeCave!=='')syncLiveRoster(observed.roster);
}
function currentCaveTitle(){
  return caveTitles.get(context.split('|')[0])||activeCave;
}
async function withGameScene(reader){
  const expression='(()=>{const tracker=globalThis['+JSON.stringify(tag)+'],scene=tracker?.scene?.();return scene?.player&&scene.sys.isActive()?('+reader.toString()+').call(scene,tracker.weaponInfo):null})()';
  const data=await cmd('Runtime.evaluate',{expression,returnByValue:true});
  if(data.exceptionDetails)throw Error('Scene read unavailable');
  return data.result?.value;
}
function readHuntState(weaponInfo,xpBarFor){
  const scene=this;
  if(!scene)return null;
  const p=scene.player,actors=[p,...(scene._troopAllies||[]).filter(a=>a._isRecruit)];
  const bags=[...new Set((p._procSlots||[]).slice(1).map(slot=>slot.cfg?.key).filter(Boolean))].sort();
  const roster=actors.map(a=>{
      const check=weaponInfo?.(scene,a);
      return {name:a.name,role:a===p?'Player':a.classId,kit:a===p?undefined:(a._kit||[]).filter(k=>!a._kitDisabled?.has(k.id)).map(k=>k.label).join(' / '),
        item:check?.item||(a===p?p.equipment?.[0]?.identifier:p.clanMembers?.find(m=>m.name===a.name)?.equipment?.weapon),
        weaponCheck:check,activeProc:a._weaponProc?.key||'',effect:a._weaponProc?.key||a._weaponPassive?.key||''};
  });
  const control=JSON.stringify([bags,[...(scene._autocastState||[])].filter(([,v])=>v.enabled).map(([k,v])=>[k,v.rank]).sort(),
    roster.map(a=>[a.name,a.item,(a.kit||'').split(' / ').filter(Boolean).sort()]).sort()]);
  // Pair held swaps across resulting pool totals while keeping other equipment and the build fixed.
  const equipment=Object.entries(p.equipment||{}).filter(([slot,item])=>slot!=='0'&&item&&item.identifier!=='immortality_charm_pp')
    .map(([slot,item])=>[slot,item.identifier,item.work??null]);
  const heldControl=JSON.stringify([p.baseStats?.maxHp,p.baseStats?.maxMana,p.level,equipment,bags,
    [...(scene._autocastState||[])].filter(([,v])=>v.enabled).map(([k,v])=>[k,v.rank]).sort()]);
  return {roster,bags,control,heldControl,maxVita:p.maxHp,xpBar:xpBarFor?.(p),name:p.name,current:p.mana,max:p.maxMana,stamp:scene._sentryRoomTick?scene._sentryDeadlineWall||0:0,
    room:String(scene._mapId||'')+'|'+String(scene._sentryRoomTick?(scene._sentryReturnMapId||'Sentry'):'')};
}
async function pollHunt(){
  if(!ready||pollBusy)return;pollBusy=true;
  const token=generation,hunt=huntId;
  try{
    const priorRoom=context,priorEpoch=roomEpoch;
    const tracker='globalThis['+JSON.stringify(tag)+']';
    const expression='(()=>{const t='+tracker+',s=t?.scene?.();if(!s?.player||!s.sys.isActive()||s._mapLoadFailed)return null;return [('+readHuntState.toString()+').call(s,t.weaponInfo,t.xpBarFor),t.roomInfo(s)]})()';
    const result=await cmd('Runtime.evaluate',{expression,returnByValue:true});
    const observation=result.result?.value;
    if(token!==generation||!observation)return;
    if(sceneProbeId){
      const id=sceneProbeId;sceneProbeId='';
      await cmd('Debugger.removeBreakpoint',{breakpointId:id}).catch(()=>{});
    }
    if(token===generation&&hunt===huntId&&context===priorRoom&&roomEpoch===priorEpoch)receiveRoom(...observation);
  }catch{/* A scene may be unavailable during loading. The next poll retries. */}
  finally{pollBusy=false}
}
setInterval(pollHunt,2000);
