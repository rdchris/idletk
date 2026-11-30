// Rebuild a hunt's record candidates only when its archive revision changes.
let bestVersion=0,bestLimit=50;
const recordHuntCache=new Map();
function collectHuntRecords(rows){
  const records=new Map(),rooms=new Map(),segments=new Map();
  for(const r of rows){
    if(r.source!=='Capture'||!r.duration)continue;
    addReportSegment(segments,r.segment||r.id.slice(0,-(r.actor.length+1)),r);
    if(!evidenceActor(r))continue;
    if(!(archiveDamageMs(r)>0))continue;
    addRoomChoice(rooms,r);
    const cap=stableMana(r),key=JSON.stringify([r.actor,r.weapon,r.kit,r.room,r.cave,r.size,cap]);
    if(!records.has(key))records.set(key,{proc:0,name:r.actor,weapon:r.weapon,kit:r.kit,room:r.room,cave:r.cave,roomName:r.roomName,size:r.size,cap,ms:0,damage:0,area:0,coverage:0,hunt:r.hunt,date:r.started||r.date});
    const t=records.get(key);t.ms+=archiveDamageMs(r);t.damage+=r.damage;t.proc+=(r.stats?.procs?.natural?.damage||0)+(r.stats?.procs?.forced?.damage||0);
    if(r.role)t.role=r.role;
    if(r.portrait)t.portrait=r.portrait;
    addBagObservation(t,r);
    rememberBagReading(t,r,r.date||r.started||0);
    if(r.mana?.ms){t.area+=r.mana.mean*r.mana.ms;t.coverage+=r.mana.ms}
  }
  const duration=[...segments.values()].reduce((ms,segment)=>ms+segment.ms,0);
  const sentryPct=sentryPercent(totalSentryMs(segments.values()),duration);
  return {records,rooms,sentryPct};
}
async function loadBests(){
  const version=++bestVersion,rank=$('recordOrder').value,basis=$('recordMana').value,room=$('recordRoom').value;
  const seconds=$('recordSeconds'),minimumSeconds=Math.max(60,Number(seconds.value)||0);
  seconds.value=String(minimumSeconds);
  const min=minimumSeconds*1000;
  const best=new Map(),rooms=new Map();
  await visitCompactEvidenceHunts((rows,meta)=>{
    let cached=recordHuntCache.get(meta.id);
    if(cached?.revision!==meta.revision){
      cached={revision:meta.revision,...collectHuntRecords(rows)};
      recordHuntCache.set(meta.id,cached);
    }
    for(const [roomId,labels] of cached.rooms){
      let options=rooms.get(roomId);
      if(!options)rooms.set(roomId,options=new Set());
      for(const label of labels)options.add(label);
    }
    for(const [key,record] of cached.records){
      const {ms,damage,cap,coverage,area}=record;
      if(ms<min||!ms||(room&&record.room!==room))continue;
      const dps=1000*damage/ms,mana=basis==='cap'?cap:coverage>=.95*ms?area/coverage:null;
      const r={...record,dps,mana,ratio:mana>0?dps*1e6/mana:null,sentryPct:cached.sentryPct};
      if(r[rank]===null)continue;
      const prev=best.get(key);if(!prev||r[rank]>prev[rank]||(r[rank]===prev[rank]&&r.ms>prev.ms))best.set(key,r)
    }
  });
  if(version!==bestVersion)return;
  options($('recordRoom'),roomChoices(rooms),'All rooms');
  const models=new Map(),ranked=[...best.values()];
  for(const r of ranked){
    rememberMemberModel(models,{actor:r.name,role:r.role,portrait:r.portrait},r.date||0);
    if(r.bagReading)rememberBagReading(models.get(r.name),r,r.bagAt);
  }
  options($('recordActor'),list(models.keys()).map(name=>[name,name]),'All characters');
  drawEvidencePicker('recordActor','actor',models);
  const actor=$('recordActor').value,actorRecords=ranked.filter(r=>!actor||r.name===actor);
  evidenceWeapons($('recordWeapon'),actorRecords.map(r=>r.weapon));
  drawEvidencePicker('recordWeapon','weapon');
  const weapon=$('recordWeapon').value,selected=actorRecords.filter(r=>!weapon||r.weapon===weapon);
  const fields=[r=>r.date,r=>r.name,r=>readableItem(r.weapon)+' '+r.kit,r=>roomLabel(r.room,r.cave,r.roomName),r=>r.size,r=>r.ms,r=>r.dps,r=>r.proc/r.ms,r=>r.mana,r=>r.ratio,r=>r.sentryPct];
  const all=sortedBy('recordTable',selected,fields,(a,b)=>b[rank]-a[rank]||b.ms-a.ms),rows=all.slice(0,bestLimit),box=$('recordTable');box.replaceChildren();
  $('recordMore').hidden=rows.length>=all.length;
  if(!rows.length){box.textContent='No eligible records for these filters. Raw DPS also includes older runs with unknown mana.';return}
  metricTable(box,['Hunt','Character','Weapon / kit','Room','Party size','Seconds','DPS','Weapon proc DPS','Sonia mana','DPS per 1M mana','Hunt Sentry time'],rows.map(r=>[new Date(r.date).toLocaleString(),r.name,[readableItem(r.weapon),r.kit].filter(Boolean).join(' · '),roomLabel(r.room,r.cave,r.roomName),r.size||'—',format(r.ms/1000),format(r.dps),format(r.proc*1000/r.ms),r.mana==null?'—':format(r.mana),r.ratio==null?'—':format(r.ratio),formatSentryPercent(r.sentryPct)]),{key:'recordTable',descending:[0,4,5,6,7,8,9,10],refresh:()=>loadBests().catch(fail)});
  [...box.querySelectorAll('tbody tr')].forEach((tr,i)=>{const link=document.createElement('button');link.textContent=tr.cells[0].textContent;
    link.onclick=()=>openRecordedHunt(rows[i].hunt).catch(fail);tr.cells[0].replaceChildren(link);
    if(rows[i].name.toLowerCase()==='sonia')tr.cells[1].append(soniaBagBadge(rows[i].bagItems));
  });
}
function refreshBests(){bestLimit=50;loadBests().catch(fail)}
$('records').ontoggle=()=>{if($('records').open)refreshBests()};
for(const id of ['recordMana','recordRoom','recordWeapon','recordSeconds'])$(id).onchange=refreshBests;
$('recordActor').onchange=()=>{$('recordWeapon').value='';refreshBests()};
$('recordMore').onclick=()=>{bestLimit+=50;loadBests().catch(fail)};

$('recordOrder').onchange=()=>{ledgerOrders.delete('recordTable');refreshBests()};
