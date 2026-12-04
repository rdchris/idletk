// This reader runs in the game scene. Use the cave's boss definition even when the boss has not spawned.
function readHuntingBoss(weaponInfo, sample = Math.random()) {
  const scene=this, map=scene._mapId;
  const zoneKey=scene.currentZoneKey?.();
  const zone=zoneKey && scene.cache?.json?.get(zoneKey);
  const definitions=Object.entries(zone?.mobs ?? {});
  const eventZone=/^(?:(?:lost_mines|inner_mines|haunted_house|chizao_tomb|pirate_invasion|bluestone_war|winter_wonderland|thanksgiving_feast)_|(?:lostmines|hauntedhouse|chizaotomb|pirateinvasion|bluestonewar|winterwonderland|thanksgivingfeast)\d)/.test(zoneKey);
  let boss=null, highestLevel=-Infinity;
  if(eventZone){
    const residents=definitions.filter(([,mob])=>mob&&!mob.isSentry&&!mob.isBoss);
    if(residents.length){
      const [id,mob]=residents[Math.floor(sample*residents.length)];
      boss={identifier:id,atlasKey:mob.atlasKey||id,label:mob.name};
    }
  }
  if(!boss)for (const [id,mob] of definitions) {
    if (!mob?.isBoss || mob.isSentry) continue;
    const level=Number(mob.level)||0;
    if (level<=highestLevel) continue;
    highestLevel=level;
    boss={identifier:id, atlasKey:mob.atlasKey || id, label:mob.name};
  }
  const monsters=scene.monsters ?? [];
  if (!boss) {
    boss=monsters.find(mob=>mob?.alive && mob.type?.isBoss)?.type ||
      scene._bossPool?.find(entry=>entry.type?.isBoss)?.type ||
      scene._anchoredSpawns?.find(entry=>entry.type?.isBoss)?.type;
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
function huntingBossArt(cave) {
  if (huntingBossCapture?.cave!==cave || huntingBossCapture.generation!==generation || huntingBossCapture.hunt!==huntId) {
    huntingBossCapture={cave,generation,hunt:huntId,sample:Math.random(),retryAt:0};
  }
  const capture=huntingBossCapture;
  if (capture.art || capture.pending || performance.now()<capture.retryAt) return capture.art;
  const map=context.split('|')[0];
  capture.pending=true;
  withGameScene(readHuntingBoss,capture.sample).then(art=>{
    if (huntingBossCapture===capture && generation===capture.generation && art?.map===map &&
        context.split('|')[0]===map && validCaveArt(art.image)) capture.art=art;
  }).catch(()=>{}).finally(()=>{
    capture.pending=false;
    capture.retryAt=performance.now()+5000;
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
    return {name:person.name,item:person.item,bagItems:recordedBagItems(person,true),label,source:image || person.portrait};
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

function renderHuntingParty(hunting) {
  const formation=$('huntingTimerParty');
  const members=partyEmotePortraits(hunting);
  const encounter=$('huntingEncounter');
  const reference=formation.firstElementChild?.firstElementChild;
  const boss=$('huntingTimerBoss');
  const nativeWidth=Number(boss.dataset.frameWidth)||boss.naturalWidth;
  const height=parseFloat(getComputedStyle(encounter).getPropertyValue('--party-sprite-height'))||144;
  const enemyWidth=hunting && reference?.naturalHeight && nativeWidth
    ? Math.round(nativeWidth*height/reference.naturalHeight) : 100;
  encounter.style.setProperty('--enemy-art-width',enemyWidth+'px');
  encounter.style.setProperty('--enemy-track',Math.max(90,enemyWidth)+'px');
  encounter.style.setProperty('--party-columns',Math.max(1,members.length));
  for (const [index,{name,item,bagItems,source}] of members.entries()) {
    let member=formation.children[index];
    if (!member) {
      member=document.createElement('div');
      const portrait=document.createElement('img');
      portrait.className='timerMemberPortrait';
      member.append(portrait,document.createElement('div'));
      formation.append(member);
    }
    const [image,equipment]=member.children;
    member.style.setProperty('--member-column',index+1);
    image.alt=name;
    if (image.getAttribute('src')!==source) image.src=source;
    const items=[item||'',...(bagItems||[])];
    const key=JSON.stringify([name,items]);
    if (equipment.dataset.loadout!==key) {
      equipment.dataset.loadout=key;
      equipment.className='timerEquipment';
      equipment.replaceChildren();
      for (const [slot,id] of items.entries()) {
        const weapon=id ? rankWeapon(id) : null;
        const tile=rankElement('span','timerWeaponSlot');
        tile.title=name+' · '+(slot?'Bag':'Held')+' · '+(weapon?.label||'Weapon unknown');
        tile.setAttribute('role','img');
        tile.setAttribute('aria-label',tile.title);
        if (weapon?.icon) {
          const icon=document.createElement('img');
          icon.src='weapon-icons/'+weapon.icon+'.png';
          icon.alt='';
          tile.append(icon);
        } else tile.append(rankElement('span','',weapon?.name||'—'));
        if (weapon?.rank) tile.append(rankElement('small','',weapon.rank));
        equipment.append(tile);
      }
    }
  }
  while (formation.children.length>members.length) formation.lastElementChild.remove();
  const names=members.map(({name,label})=>label ? name+' ('+label+')' : name).join(', ');
  if (formation.getAttribute('aria-label')!==names) {
    formation.setAttribute('aria-label',names);
    formation.title=names;
  }
  return members.length>0;
}

function renderHuntingEncounter() {
  const hunting=ready && Boolean(activeCave);
  const hasParty=renderHuntingParty(hunting);
  const cave=hunting && context ? caveLabel(context,currentCaveTitle(),roomNames.get(context.split('|')[0])) : '';
  const encounter=$('huntingEncounter');
  encounter.toggleAttribute('data-in-cave',hunting);
  encounter.toggleAttribute('data-has-party',hasParty);
  const art=cave ? huntingBossArt(cave) : null;
  setText($('huntingTimerBossName'),art?.name || cave);
  setText($('huntingTimerCave'),art?.name ? cave : '');
  const image=$('huntingTimerBoss');
  image.hidden=!art;
  $('huntingTimerBossPlaceholder').hidden=!!art;
  if (art && image.getAttribute('src')!==art.image) {
    image.dataset.frameWidth=art.frameWidth || '';
    image.src=art.image;
    image.alt=art.name;
    image.title=art.name;
  }
}
