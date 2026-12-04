let recruitPowerVersion=0,recruitPowerHunts=new Map();
const minimumRecruitPowerMs=60000;

function collectRecruitPowerHunt(rows){
  const records=new Map(),players=new Set();
  let date=Infinity;
  for(const r of rows){
    if(r.source!=='Capture')continue;
    const player=r.player||r.xpProgress?.player;
    if(player)players.add(player);
    if(r.role==='Player'&&r.actor)players.add(r.actor);
    const start=r.started??r.date;
    if(Number.isFinite(start))date=Math.min(date,start);
    if(!evidenceActor(r))continue;
    const ms=archiveDamageMs(r);
    if(!(ms>0)||!Number.isFinite(r.damage))continue;
    const key=JSON.stringify([r.actor,r.weapon,r.kit,r.room,r.cave,r.size,stableMana(r)]);
    if(!records.has(key))records.set(key,{name:r.actor,weapon:r.weapon,room:r.room,cave:r.cave,
      roomName:r.roomName,ms:0,damage:0});
    const t=records.get(key);
    t.ms+=ms;t.damage+=r.damage;
  }
  return {records:[...records.values()],players,date:Number.isFinite(date)?date:null};
}

function betterRecruitPowerRecord(candidate,prior){
  return !prior||candidate.dps>prior.dps||(candidate.dps===prior.dps&&
    (candidate.ms>prior.ms||(candidate.ms===prior.ms&&candidate.date>prior.date)));
}

function buildRecruitPowerRankings(hunts){
  const bests=new Map();
  for(const [id,hunt] of hunts){
    for(const r of hunt.records){
      const player=hunt.players.size?hunt.players.has(r.name):isSoniaName(r.name);
      if(player||r.ms<minimumRecruitPowerMs||!identifiedPartyWeapon(r.weapon))continue;
      const weapon=rankWeapon(r.weapon).label,key=JSON.stringify([r.name,weapon]);
      const score={...r,weapon,dps:1000*r.damage/r.ms,date:hunt.date,hunt:id};
      if(Number.isFinite(score.dps)&&betterRecruitPowerRecord(score,bests.get(key)))bests.set(key,score);
    }
  }
  return [...bests.values()].sort((a,b)=>b.dps-a.dps||a.name.localeCompare(b.name)||a.weapon.localeCompare(b.weapon));
}

function renderRecruitPowerRankings(hunts){
  const filters=bestHuntFilters.read(),root=$('recruitPowerTable');
  const eligible=[...hunts].filter(([,hunt])=>hunt.records&&matchesBestHunt(hunt.context,filters));
  const ranked=buildRecruitPowerRankings(eligible);
  const filtered=filters.cave||filters.party||filters.mana||filters.vita;
  $('recruitPowerStatus').textContent=ranked.length?ranked.length+' matching records':
    filtered?'No rankings match these filters. Try a wider range or another cave or party type.':
    'No recruit and weapon combinations have a qualifying DPS reading yet.';
  root.replaceChildren();
  root.hidden=!ranked.length;
  if(!ranked.length)return;
  metricTable(root,['Rank','Recruit','Weapon','Best DPS','Hunt'],ranked.map((r,i)=>[
    i+1,r.name,r.weapon,format(r.dps),''
  ]),{skip:[0,1,2,3,4],initial:{col:3,desc:true}});
  for(const [i,row] of [...root.querySelector('tbody').rows].entries()){
    const r=ranked[i],cell=row.cells[4];
    const link=lineupElement(cell,'a','recordHuntLink',caveLabel(r.room,r.cave,r.roomName));
    link.href='#history/hunt/'+encodeURIComponent(r.hunt)+'/'+encodeURIComponent(r.name);
    link.onclick=event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      openArchivedHunt(r.hunt,{actor:r.name}).catch(fail);
    };
    if(r.date!=null){
      const date=new Date(r.date);
      const time=lineupElement(cell,'time','',date.toLocaleDateString(undefined,{dateStyle:'short'}));
      time.dateTime=date.toISOString();
      link.title=huntDateFormat.format(date);
    }
  }
}

async function refreshRecruitPowerRankings(){
  if($('recruit-power-rankings').hidden)return;
  const status=$('recruitPowerStatus'),version=++recruitPowerVersion,next=new Map();
  status.textContent='Reading hunt records…';
  try{
    await visitCompactEvidenceHunts((rows,meta)=>{
      const saved=recruitPowerHunts.get(meta.id);
      if(saved?.revision===meta.revision){next.set(meta.id,saved);return}
      const {eligible}=leaderboardCapture(rows,meta);
      const context=bestHuntCaptureContext(rows,meta.trial?.gear?.mode);
      const sample=eligible&&context.party&&!meta.excluded?collectRecruitPowerHunt(rows):null;
      next.set(meta.id,{...sample,context,revision:meta.revision});
    },{includeExcluded:true});
    if(version!==recruitPowerVersion)return;
    recruitPowerHunts=next;
    if($('recruit-power-rankings').hidden)return;
    bestHuntFilters.setRecords([...next.values()].map(hunt=>hunt.context));
    renderRecruitPowerRankings(next);
  }catch(error){
    if(version!==recruitPowerVersion)return;
    status.textContent='Could not read hunt records.';
    fail(error);
  }
}
