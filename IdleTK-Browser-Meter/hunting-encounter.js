// This reader runs in the game scene. Use the cave's boss definition even when the boss has not spawned.
function readHuntingBoss(_weaponInfo,zoneOverride) {
  const scene=this, map=scene._mapId;
  const zoneKey=zoneOverride || scene.currentZoneKey?.();
  const zone=zoneKey && scene.cache?.json?.get(zoneKey);
  const definitions=Object.entries(zone?.mobs ?? {});
  const chizaoTomb=/^(?:chizao_tomb|chizaotomb\d+)_zone$/.test(zoneKey);
  const eventZone=zone?.zone?.region==='Event' || /^(?:(?:lost_mines|inner_mines|haunted_house|pirate_invasion|bluestone_war|winter_wonderland|thanksgiving_feast)_|(?:lostmines|hauntedhouse|pirateinvasion|bluestonewar|winterwonderland|thanksgivingfeast)\d)/.test(zoneKey);
  let boss=null, highestLevel=-Infinity;
  if(chizaoTomb){
    // All tomb tiers share Chizao's atlas, and the boss only spawns in the final chamber.
    const identifier=definitions.find(([id])=>/(?:^|_)tomb_chizao$/.test(id))?.[0] || 'tomb_chizao';
    boss={identifier,atlasKey:'tomb_chizao',label:'Chizao'};
  }else if(eventZone){
    const items=scene.cache?.json?.get('items');
    const legendaryIds=new Set(Array.isArray(items)?items.filter(item=>item?.rarityClass==='legendary').map(item=>item.identifier):[]);
    function isLegendary(drop){
      const id=drop?.identifier;
      return id && (scene.inventorySystem?.getByIdentifier?.(id)?.rarityClass==='legendary' || legendaryIds.has(id));
    }
    const candidates=[];
    for(const [id,mob] of definitions){
      if(!mob || mob.isDummy || mob.isSentry || id.endsWith('_sentry'))continue;
      const legendary=!!(mob.drops?.loot?.some(isLegendary) || mob.drops?.rareLoot?.some(isLegendary));
      candidates.push({id,mob,legendary,hp:Number(mob.vita)||0});
    }
    candidates.sort((a,b)=>Number(b.legendary)-Number(a.legendary) || b.hp-a.hp ||
      Number(!!b.mob.isBoss)-Number(!!a.mob.isBoss) || a.id.localeCompare(b.id));
    const best=candidates[0];
    if(best && (best.legendary || best.hp>0 || best.mob.isBoss)){
      boss={identifier:best.id,atlasKey:best.mob.atlasKey||best.id,label:best.mob.name};
    }
  }
  if(!boss)for (const [id,mob] of definitions) {
    if (!mob?.isBoss || mob.isSentry || id.endsWith('_sentry') || mob.isDummy) continue;
    const level=Number(mob.level)||0;
    if (level<=highestLevel) continue;
    highestLevel=level;
    boss={identifier:id, atlasKey:mob.atlasKey || id, label:mob.name};
  }
  const monsters=zoneOverride ? [] : scene.monsters ?? [];
  if (!boss && !zoneOverride) {
    const isBoss=type=>type?.isBoss && !type.isDummy && !type.isSentry && !type.identifier?.endsWith('_sentry');
    boss=monsters.find(mob=>mob?.alive && isBoss(mob.type))?.type ||
      scene._bossPool?.find(entry=>isBoss(entry.type))?.type ||
      scene._anchoredSpawns?.find(entry=>isBoss(entry.type))?.type;
  }
  if (!boss) return null;
  const mob=monsters.find(candidate=>candidate?.type?.identifier===boss.identifier);
  const atlas=mob?.type?.atlasKey || boss.atlasKey || boss.identifier;
  const texture=scene.textures?.exists(atlas) ? scene.textures.get(atlas) : mob?.sprite?.texture;
  if (!texture || texture.key==='__DEFAULT') {
    // Use the same lazy atlas loader as the game's creature previews.
    if (atlas && !scene.load?.isLoading?.()) scene.ensureMobAtlasLoaded?.(atlas,()=>{});
    return null;
  }
  const direction=['FACE_DOWN_0','WALK_DOWN_0'].find(frame=>texture.has?.(frame));
  const frame=direction && texture.get(direction);
  if (!frame?.source?.image || frame.rotated || !(frame.cutWidth>0 && frame.cutHeight>0)) return null;
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,96/Math.max(frame.cutWidth,frame.cutHeight));
  canvas.width=Math.max(1,Math.round(frame.cutWidth*scale));
  canvas.height=Math.max(1,Math.round(frame.cutHeight*scale));
  const brush=canvas.getContext('2d');
  if (!brush) return null;
  brush.imageSmoothingEnabled=false;
  brush.drawImage(frame.source.image,frame.cutX,frame.cutY,frame.cutWidth,frame.cutHeight,0,0,canvas.width,canvas.height);
  const name=boss.label || mob?.type?.label || String(boss.identifier || 'Cave boss').replaceAll('_',' ');
  return {map,name,frameWidth:frame.cutWidth,image:canvas.toDataURL('image/png')};
}

let huntingBossCapture=null;
function huntingBossArt(cave,zone) {
  if (huntingBossCapture?.generation!==generation || huntingBossCapture?.hunt!==huntId) {
    huntingBossCapture={generation,hunt:huntId,entries:new Map()};
  }
  const capture=huntingBossCapture, key=zone||cave;
  if (!capture.entries.has(key)) capture.entries.set(key,{retryAt:0});
  const entry=capture.entries.get(key);
  if (entry.art || entry.pending || performance.now()<entry.retryAt) return entry.art;
  const map=context.split('|')[0];
  entry.pending=true;
  withGameScene(readHuntingBoss,zone).then(art=>{
    if (huntingBossCapture===capture && generation===capture.generation && art &&
        (zone || art.map===map) && validCaveArt(art.image)) entry.art=art;
  }).catch(()=>{}).finally(()=>{
    entry.pending=false;
    entry.retryAt=performance.now()+5000;
  });
}

const huntingEmotes=['HAPPY','EMBARRASSED','WINK','SURPRISED','ANGRY','SARCASTIC','ANNOYED'];
let huntingEmoteCapture=null;
function huntingEmoteArt(party,hunting) {
  if (huntingEmoteCapture?.hunting!==hunting || huntingEmoteCapture?.hunt!==huntId || huntingEmoteCapture?.generation!==generation) {
    huntingEmoteCapture={hunting,hunt:huntId,generation,members:new Map(),retryAt:0,attempts:0};
  }
  const capture=huntingEmoteCapture, members=capture.members;
  const roster=new Set(party.map(person=>person.name));
  for (const name of members.keys()) if (!roster.has(name)) members.delete(name);
  const used=new Set(Array.from(members.values(),member=>member.emote));
  for (const person of party) {
    const prior=members.get(person.name);
    if (prior && prior.portrait===person.portrait) continue;
    const choices=huntingEmotes.filter(emote=>!used.has(emote));
    const pool=choices.length ? choices : huntingEmotes;
    const emote=prior?.emote || (hunting ? pool[Math.floor(Math.random()*pool.length)] : 'BORED');
    members.set(person.name,{portrait:person.portrait,emote});
    used.add(emote);
    capture.retryAt=0;
    capture.attempts=0;
  }
  const missing=[...members].filter(([,member])=>!member.image);
  if (!missing.length || capture.pending || performance.now()<capture.retryAt) return members;
  const requested=new Map(missing);
  capture.pending=true;
  capture.retryAt=performance.now()+(++capture.attempts<=3 ? 2000 : 15000);
  withGameScene(readRosterArt,missing.map(([name,member])=>[name,member.emote])).then(result=>{
    if (huntingEmoteCapture!==capture || !ready || Boolean(activeCave)!==hunting || huntId!==capture.hunt || generation!==capture.generation) return;
    for (const {name,image,emote} of result || []) {
      const member=requested.get(name);
      if (member && member===members.get(name) && member.emote===emote && validCaveArt(image)) member.image=image;
    }
  }).catch(()=>{}).finally(()=>{capture.pending=false});
  return members;
}

function partyEmotePortraits(hunting) {
  const party=displayedParty();
  const emotes=huntingEmoteArt(party,hunting);
  return party.map(person=>{
    const emote=emotes.get(person.name);
    const image=emote.image || (!hunting && person.boredPortrait);
    const label=image ? emote.emote[0]+emote.emote.slice(1).toLowerCase() : '';
    return {name:person.name,label,source:image || person.portrait};
  }).filter(member=>member.source);
}

function renderIdleParty() {
  const lineup=$('idleParty');
  const members=partyEmotePortraits(false);
  for (const [index,member] of members.entries()) {
    let image=lineup.children[index];
    if (!image) {
      image=document.createElement('img');
      lineup.append(image);
    }
    if (image.alt!==member.name) image.alt=member.name;
    showPortrait(image,member.source,'bottom',64);
  }
  while (lineup.children.length>members.length) lineup.lastElementChild.remove();
  lineup.hidden=!members.length;
}

function renderHuntingParty(formation,members) {
  for (const [index,{name,source}] of members.entries()) {
    let member=formation.children[index];
    if (!member) {
      member=document.createElement('div');
      const portrait=document.createElement('img');
      portrait.className='timerMemberPortrait';
      member.append(portrait);
      formation.append(member);
    }
    const [image]=member.children;
    image.alt=name;
    if (image.getAttribute('src')!==source) image.src=source;
  }
  while (formation.children.length>members.length) formation.lastElementChild.remove();
  const names=members.map(({name,label})=>label ? name+' ('+label+')' : name).join(', ');
  if (formation.getAttribute('aria-label')!==names) {
    formation.setAttribute('aria-label',names);
    formation.title=names;
  }
}

function renderHuntingEncounter() {
  const hunting=ready && Boolean(activeCave);
  const members=partyEmotePortraits(hunting);
  renderHuntingParty($('huntingTimerParty'),members);
  renderHuntingParty($('timerSummaryParty'),members);
  const cave=hunting && context ? caveLabel(context,currentCaveTitle(),roomNames.get(context.split('|')[0])) : '';
  const encounter=$('huntingEncounter');
  encounter.toggleAttribute('data-in-cave',hunting);
  encounter.toggleAttribute('data-has-party',members.length>0);
  const stops=hunting && typeof activeCycleStops!=='undefined' && activeCycleStops;
  const bosses=stops ? stops.map(stop=>({label:stop.label,art:stop.zone || stop.label===cave ?
    huntingBossArt(stop.label,stop.zone) : null})) : [{label:cave,art:cave ? huntingBossArt(cave) : null}];
  setText($('huntingTimerBossName'),bosses.map(b=>b.art?.name || b.label).join(' / '));
  setText($('huntingTimerCave'),bosses.some(b=>b.art) ? bosses.map(b=>b.label).join(' / ') : '');
  $('huntingTimerBossPlaceholder').hidden=bosses.some(b=>b.art);
  for (const first of [$('huntingTimerBoss'),$('timerSummaryBoss')]) {
    let image=first;
    for (const [index,{art}] of bosses.entries()) {
      if (index) {
        if (!image.nextElementSibling?.hasAttribute('data-cycle-boss')) {
          const extra=document.createElement('img');
          extra.setAttribute('data-cycle-boss','');
          image.after(extra);
        }
        image=image.nextElementSibling;
      }
      image.hidden=!art;
      if (art) {
        image.dataset.frameWidth=art.frameWidth || '';
        if (image.getAttribute('src')!==art.image) image.src=art.image;
        image.alt=art.name;
        image.title=art.name;
      }
    }
    while (image.nextElementSibling?.hasAttribute('data-cycle-boss')) image.nextElementSibling.remove();
  }
}

// Mirror the live crafting overlay's paper doll in its current draw order.
// Stored orders and apprentice batches do not open this overlay.
function readCraftingPreview(_weaponInfo,{draw,previousFrame}) {
  const overlay=this.scene?.get?.('UIScene')?._craftingOverlay;
  if (!overlay?.isOpen?.() || overlay._finished) return null;
  const preview={recipe:overlay._entry?.recipe?.label || ''};
  const doll=overlay._doll;
  if (!draw || !doll?._body || !doll._head) return preview;
  const layers=doll._visualContainer?.list?.filter(sprite=>sprite.visible!==false);
  if (!layers?.length || layers.some(({frame})=>!frame?.source?.image || frame.rotated || !frame.cutWidth || !frame.cutHeight)) return preview;
  const frameKey=JSON.stringify(layers.map(sprite=>[sprite.texture.key,sprite.frame.name,sprite.x,sprite.y]));
  if (frameKey===previousFrame) return preview;

  const canvas=document.createElement('canvas');
  canvas.width=56;
  canvas.height=54;
  const brush=canvas.getContext('2d');
  if (!brush) return preview;
  // Keep the feet anchored while trimmed frames change size on each swing.
  brush.imageSmoothingEnabled=false;
  for (const sprite of layers) {
    const {frame}=sprite;
    const x=Math.round(28+sprite.x-sprite.displayOriginX+frame.x);
    const y=Math.round(50+sprite.y-sprite.displayOriginY+frame.y);
    brush.drawImage(frame.source.image,frame.cutX,frame.cutY,frame.cutWidth,frame.cutHeight,x,y,frame.cutWidth,frame.cutHeight);
  }
  return {...preview,frameKey,image:canvas.toDataURL('image/png')};
}

let craftingPreview=null, craftingPreviewBusy=false, nextCraftingSample=0;
function renderCraftingPreview(preview) {
  const timers=$('crafterTimers');
  timers.toggleAttribute('data-player-crafting',!!preview);
  for (const id of ['summaryCraftingPreview','detailedCraftingPreview']) {
    const panel=$(id),[image,caption]=panel.children;
    panel.hidden=!preview;
    if (!preview) {
      image.hidden=true;
      image.removeAttribute('src');
      continue;
    }
    setText(caption.lastElementChild,preview.recipe);
    image.hidden=!preview.image;
    if (preview.image && image.getAttribute('src')!==preview.image) image.src=preview.image;
  }
}

async function pollCraftingPreview() {
  if (craftingPreview && (!ready || craftingPreview.generation!==generation)) {
    craftingPreview=null;
    renderCraftingPreview(null);
  }
  if (!ready || craftingPreviewBusy || document.hidden || $('liveView').hidden ||
      $('crafterTimers').hasAttribute('data-panel-minimized') || performance.now()<nextCraftingSample) return;
  const token=generation;
  const showArt=!$('crafterTimers').hasAttribute('data-hide-preview') && !document.body.classList.contains('hidePortraits');
  const draw=showArt && (!craftingPreview?.image || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  craftingPreviewBusy=true;
  try {
    const preview=await withGameScene(readCraftingPreview,{draw,previousFrame:craftingPreview?.frameKey});
    if (!ready || token!==generation) return;
    if (preview) {
      const art=validCaveArt(preview.image) ? preview : craftingPreview;
      if (preview.recipe!==craftingPreview?.recipe || art?.frameKey!==craftingPreview?.frameKey) {
        craftingPreview={generation:token,recipe:preview.recipe,image:art?.image,frameKey:art?.frameKey};
        renderCraftingPreview(craftingPreview);
      }
    } else if (craftingPreview) {
      craftingPreview=null;
      renderCraftingPreview(null);
    }
  } catch {
    // A scene can disappear while the game is loading or the debugger disconnects.
    if (craftingPreview?.generation===token) {
      craftingPreview=null;
      renderCraftingPreview(null);
    }
  } finally {
    craftingPreviewBusy=false;
    nextCraftingSample=performance.now()+(craftingPreview && draw ? 0 : 250);
  }
}
