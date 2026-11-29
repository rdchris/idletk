// The hunt index keeps a run's segments together. Only personal bests survive each run.
let bestVersion=0,bestLimit=50;
async function loadBests(){
  const version=++bestVersion,rank=$('recordOrder').value,basis=$('recordMana').value,room=$('recordRoom').value;
  const search=$('recordSearch').value.trim().toLowerCase();
  const seconds=$('recordSeconds'),minimumSeconds=Math.max(60,Number(seconds.value)||0);
  seconds.value=String(minimumSeconds);
  const min=minimumSeconds*1000;
  const best=new Map(),rooms=new Map(),run=new Map(),segments=new Map();let current;
  function finish(){
    const duration=[...segments.values()].reduce((ms,segment)=>ms+segment.ms,0);
    const sentryPct=sentryPercent(totalSentryMs(segments.values()),duration);
    for(const [key,r] of run){
      r.sentryPct=sentryPct;
      if(r.ms<min||!r.ms)continue;
      r.dps=1000*r.damage/r.ms;r.mana=basis==='cap'?r.cap:r.coverage>=.95*r.ms?r.area/r.coverage:null;
      r.ratio=r.mana>0?r.dps*1e6/r.mana:null;if(r[rank]===null)continue;
      const prev=best.get(key);if(!prev||r[rank]>prev[rank]||(r[rank]===prev[rank]&&r.ms>prev.ms))best.set(key,r)
    }
    run.clear();segments.clear()
  }
  await visitEvidenceIndex('hunt',null,r=>{
    if(current!==r.hunt){finish();current=r.hunt}
    if(r.source!=='Capture'||!r.duration)return;
    addReportSegment(segments,r.segment||r.id.slice(0,-(r.actor.length+1)),r);
    if(['Unassigned','Ally'].includes(r.role)||['Troops','Spirits','Shared venom'].includes(r.actor))return;
    if(!(archiveDamageMs(r)>0))return;
    addRoomChoice(rooms,r);if((room&&r.room!==room)||!((r.actor+' '+readableItem(r.weapon)).toLowerCase().includes(search)))return;
    const cap=stableMana(r),key=JSON.stringify([r.actor,r.weapon,r.kit,r.room,r.cave,r.size,cap]);
    if(!run.has(key))run.set(key,{proc:0,name:r.actor,weapon:r.weapon,kit:r.kit,room:r.room,cave:r.cave,roomName:r.roomName,size:r.size,cap,ms:0,damage:0,area:0,coverage:0,hunt:r.hunt,date:r.started||r.date});
    const t=run.get(key);t.ms+=r.duration;t.damage+=r.damage;t.proc+=(r.stats?.procs?.natural?.damage||0)+(r.stats?.procs?.forced?.damage||0);
    if(r.mana?.ms){t.area+=r.mana.mean*r.mana.ms;t.coverage+=r.mana.ms}
  });finish();if(version!==bestVersion)return;
  options($('recordRoom'),roomChoices(rooms),'All rooms');
  const fields=[r=>r.date,r=>r.name,r=>readableItem(r.weapon)+' '+r.kit,r=>roomLabel(r.room,r.cave,r.roomName),r=>r.size,r=>r.ms,r=>r.dps,r=>r.proc/r.ms,r=>r.mana,r=>r.ratio,r=>r.sentryPct];
  const all=sortedBy('recordTable',[...best.values()],fields,(a,b)=>b[rank]-a[rank]||b.ms-a.ms),rows=all.slice(0,bestLimit),box=$('recordTable');box.replaceChildren();
  $('recordMore').hidden=rows.length>=all.length;
  if(!rows.length){box.textContent='No eligible records for these filters. Raw DPS also includes older runs with unknown mana.';return}
  metricTable(box,['Hunt','Character','Weapon / kit','Room','Party size','Seconds','DPS','Weapon proc DPS','Sonia mana','DPS per 1M mana','Hunt Sentry time'],rows.map(r=>[new Date(r.date).toLocaleString(),r.name,[readableItem(r.weapon),r.kit].filter(Boolean).join(' · '),roomLabel(r.room,r.cave,r.roomName),r.size||'—',format(r.ms/1000),format(r.dps),format(r.proc*1000/r.ms),r.mana==null?'—':format(r.mana),r.ratio==null?'—':format(r.ratio),formatSentryPercent(r.sentryPct)]),{key:'recordTable',descending:[0,4,5,6,7,8,9,10],refresh:()=>loadBests().catch(fail)});
  [...box.querySelectorAll('tbody tr')].forEach((tr,i)=>{const link=document.createElement('button');link.textContent=tr.cells[0].textContent;
    link.onclick=async()=>{location.hash='history';openArchivePage();const history=$('history');if(!history.open){history.dataset.jump='true';history.open=true}await listHunts(true);await showHunt(rows[i].hunt);$('huntDetails').scrollIntoView()};tr.cells[0].replaceChildren(link)});
}
function refreshBests(){bestLimit=50;loadBests().catch(fail)}
$('records').ontoggle=()=>{if($('records').open)refreshBests()};
for(const id of ['recordOrder','recordMana','recordRoom','recordSearch','recordSeconds'])$(id).onchange=refreshBests;
$('recordMore').onclick=()=>{bestLimit+=50;loadBests().catch(fail)};

$('recordOrder').onchange=()=>{ledgerOrders.delete('recordTable');refreshBests()};
