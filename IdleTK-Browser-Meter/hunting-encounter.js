// This reader runs in the game scene. Use the cave's boss definition even when the boss has not spawned.
function readHuntingBoss() {
  const scene=this, map=scene._mapId;
  const zoneKey=scene.currentZoneKey?.();
  const zone=zoneKey && scene.cache?.json?.get(zoneKey);
  let boss=null, highestLevel=-Infinity;
  for (const [id,mob] of Object.entries(zone?.mobs ?? {})) {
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
  const texture=mob?.sprite?.texture || (scene.textures?.exists(atlas) && scene.textures.get(atlas));
  if (!texture) {
    // Use the same lazy atlas loader as the game's creature previews.
    if (atlas && !scene.load?.isLoading?.()) scene.ensureMobAtlasLoaded?.(atlas,()=>{});
    return null;
  }
  const direction=['FACE_LEFT_0','FACE_DOWN_0'].find(frame=>texture.has?.(frame));
  const frame=direction ? texture.get(direction) : mob?.sprite?.frame;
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
  return {map,name,image:canvas.toDataURL('image/png')};
}

let huntingBossCapture=null;
function huntingBossArt(cave) {
  if (huntingBossCapture?.cave!==cave || huntingBossCapture.generation!==generation) {
    huntingBossCapture={cave,generation,retryAt:0};
  }
  const capture=huntingBossCapture;
  if (capture.art || capture.pending || performance.now()<capture.retryAt) return capture.art;
  const map=context.split('|')[0];
  capture.pending=true;
  withGameScene(readHuntingBoss).then(art=>{
    if (huntingBossCapture===capture && generation===capture.generation && art?.map===map &&
        context.split('|')[0]===map && validCaveArt(art.image)) capture.art=art;
  }).catch(()=>{}).finally(()=>{
    capture.pending=false;
    capture.retryAt=performance.now()+5000;
  });
}

function renderIdleParty() {
  const lineup=$('idleParty');
  const members=displayedParty().filter(member=>member.portrait);
  const frame=matchMedia('(max-width:600px)').matches?48:64;
  for (const [index,member] of members.entries()) {
    let image=lineup.children[index];
    if (!image) {
      image=document.createElement('img');
      lineup.append(image);
    }
    if (image.alt!==member.name) image.alt=member.name;
    showPortrait(image,member.portrait,'bottom',frame);
  }
  while (lineup.children.length>members.length) lineup.lastElementChild.remove();
  lineup.hidden=!members.length;
}

function renderHuntingParty() {
  const formation=$('huntingTimerParty');
  const [leader,...roster]=displayedParty();
  const followers=roster.filter(member=>member.portrait);
  const members=[...followers];
  if (leader?.boredPortrait || leader?.portrait) members.push(leader);
  for (const [index,person] of members.entries()) {
    const front=person===leader;
    let image=formation.children[index];
    if (!image) {
      image=document.createElement('img');
      image.alt='';
      formation.append(image);
    }
    const source=(front && person.boredPortrait) || person.portrait;
    if (image.getAttribute('src')!==source) image.src=source;
    image.classList.toggle('timerPartyLeader',front);
    if (!front) {
      const x=followers.length===1 ? 32 : 18+index*36/(followers.length-1);
      image.style.setProperty('--timer-party-x',x+'%');
    }
  }
  while (formation.children.length>members.length) formation.lastElementChild.remove();
  const names=members.map(person=>person.name+(person===leader && person.boredPortrait?' (Bored)':'')).reverse().join(', ');
  if (formation.getAttribute('aria-label')!==names) {
    formation.setAttribute('aria-label',names);
    formation.title=names;
  }
  return members.length>0;
}

function renderHuntingEncounter() {
  const hasParty=renderHuntingParty();
  const cave=ready && activeCave && context ? caveLabel(context,currentCaveTitle(),roomNames.get(context.split('|')[0])) : '';
  const encounter=$('huntingEncounter');
  encounter.hidden=!cave && !hasParty;
  encounter.toggleAttribute('data-in-cave',!!cave);
  encounter.toggleAttribute('data-has-party',hasParty);
  setText($('huntingTimerCave'),cave);
  const art=cave ? huntingBossArt(cave) : null;
  const image=$('huntingTimerBoss');
  image.hidden=!art;
  $('huntingTimerBossPlaceholder').hidden=!!art;
  if (art && image.getAttribute('src')!==art.image) {
    image.src=art.image;
    image.alt=art.name;
    image.title=art.name;
  }
}
