let recruitPowerVersion=0,recruitPowerHunts=new Map();
const minimumRecruitPowerMs=60000;

function collectRecruitPowerHunt(rows){
  const records=new Map(),players=new Set();
  let date=Infinity;
  for(const segment of capturedPartySegments(rows).values()){
    const party=partyReadings(segment);
    for(const r of segment){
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
        roomName:r.roomName,companions:new Map(),ms:0,damage:0});
      const t=records.get(key);
      addCompanions(t.companions,party,r.actor,r.duration,ms/r.duration);
      t.ms+=ms;t.damage+=r.damage;
    }
  }
  return {records:[...records.values()],players,date:Number.isFinite(date)?date:null};
}

function betterRecruitPowerRecord(candidate,prior){
  return !prior||candidate.dps>prior.dps||(candidate.dps===prior.dps&&
    (candidate.ms>prior.ms||(candidate.ms===prior.ms&&candidate.date>prior.date)));
}

function buildRecruitPowerRankings(hunts,method='best'){
  const combos=new Map();
  for(const [id,hunt] of hunts){
    const bests=new Map();
    for(const r of hunt.records){
      const player=hunt.players.size?hunt.players.has(r.name):isSoniaName(r.name);
      if(player||r.ms<minimumRecruitPowerMs||!identifiedPartyWeapon(r.weapon))continue;
      const weapon=rankWeapon(r.weapon).label,key=JSON.stringify([r.name,weapon]);
      const score={...r,weapon,dps:1000*r.damage/r.ms,date:hunt.date,hunt:id};
      if(Number.isFinite(score.dps)&&betterRecruitPowerRecord(score,bests.get(key)))bests.set(key,score);
    }
    for(const [key,result] of bests){
      if(!combos.has(key))combos.set(key,[]);
      combos.get(key).push(result);
    }
  }
  const ranked=[];
  for(const results of combos.values()){
    results.sort((a,b)=>b.dps-a.dps||b.ms-a.ms||b.date-a.date||a.hunt.localeCompare(b.hunt));
    ranked.push({...results[0],...bestHuntScoreSample(results,method,'dps'),results,count:results.length,
      average:results.reduce((sum,r)=>sum+r.dps,0)/results.length});
  }
  return ranked.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)||a.weapon.localeCompare(b.weapon));
}

function renderRecruitPowerRankings(hunts){
  const filters=bestHuntFilters.read(),root=$('recruitPowerCards');
  const method=$('huntRankSample').value,average=method==='top-five';
  const eligible=[...hunts].filter(([,hunt])=>hunt.records&&matchesBestHunt(hunt.context,filters));
  const ranked=buildRecruitPowerRankings(eligible,method);
  const filtered=filters.cave||filters.party||filters.mana||filters.vita;
  $('recruitPowerStatus').textContent=ranked.length?ranked.length+' matching records':
    filtered?'No rankings match these filters. Try a wider range or another cave or party type.':
    'No recruit and weapon combinations have a qualifying DPS reading yet.';
  root.hidden=!ranked.length;
  const cards=ranked.map((best,index)=>{
    const key=JSON.stringify([best.name,best.weapon]);
    const report=best.sample.length===1?{hunt:best.hunt,actor:best.name}:null;
    const label=average?'Top 5 average DPS':'Best DPS';
    const {card,meta,score}=bestHuntRankCard(key,index+1,best.name,label,format(best.score),report);
    score.title=comparisonNumber.format(best.score);
    lineupElement(meta,'span','rankWeaponName',best.weapon);
    const sampleCount=best.sample.length;
    lineupElement(meta,'span','',average?sampleCount+(sampleCount===1?' hunt in score':' hunts in score'):
      'Average hunt best '+format(best.average));
    const count=best.count+(best.count===1?' hunt':' hunts');
    addBestHuntCardDetails(card,'Hunt history · '+count,body=>{
      if(average)lineupElement(body,'div','rankDetailReadings','Average DPS across all '+count+' · '+format(best.average));
      renderBestHuntResults(body,best.results,'Top hunts by DPS',(item,r)=>{
        const layout=lineupElement(item,'div','recruitResultRow');
        const link=lineupElement(layout,'a','recordHuntLink',caveLabel(r.room,r.cave,r.roomName));
        linkHuntReport(link,r.hunt,r.name);
        lineupElement(link,'strong','',format(r.dps));
        if(r.date!=null){
          const date=new Date(r.date);
          const time=lineupElement(link,'time','',date.toLocaleDateString(undefined,{dateStyle:'short'}));
          time.dateTime=date.toISOString();
          link.title=huntDateFormat.format(date);
        }
        renderCompanions(layout,r.companions);
        const hunt=hunts.get(r.hunt);
        renderBestHuntBreakdown(item,r.hunt,hunt.context,hunt.revision);
      });
    });
    return card;
  });
  replaceBestHuntCards(root,cards);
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
      const sample=eligible&&!meta.excluded?collectRecruitPowerHunt(rows):null;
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
