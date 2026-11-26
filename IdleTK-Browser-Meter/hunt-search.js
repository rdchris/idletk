// Group indexed character records into hunts, counting shared segment measurements once.
function huntExperience(segments){
  let sum=0,count=0;
  for(const s of segments){if(!Number.isFinite(s.xp))return null;sum+=s.xp;count++}
  return count?sum:null;
}
function newHuntSummary(id){
  return {id,members:new Map(),segments:new Map(),rooms:new Set(),roomKeys:new Set(),actors:new Map(),supportByActor:new Map(),caves:new Set(),complete:false,damage:0};
}
function addHuntRow(h,r){
  h.excluded||=isPalaceRun(r);
  const key=r.segment||(r.source==='Capture'?r.id.slice(0,-(r.actor.length+1)):r.hunt);
  const prev=h.segments.get(key);
  // Discard the heavy combat stats as soon as the cursor advances.
  if(!prev||r.duration>=prev.duration)h.segments.set(key,{
    duration:r.duration,xp:r.xp,mana:r.mana,started:r.started,date:r.date
  });
  h.complete||=r.source==='Capture'&&r.huntComplete===true;
  const previous=h.supportByActor.has(r.actor)?h.supportByActor.get(r.actor):0;
  h.supportByActor.set(r.actor,addSupportDamage(previous,archivedSupportDamage(r)));
  h.damage+=r.damage;h.actors.set(r.actor,(h.actors.get(r.actor)||0)+r.damage);
  if(r.cave||r.room||r.roomName)h.caves.add(caveLabel(r.room,r.cave,r.roomName));
  if(r.room){
    h.roomKeys.add(r.room);
    h.rooms.add(roomLabel(r.room,r.cave,r.roomName));
  }
  if(['Troops','Spirits','Shared venom'].includes(r.actor))return;
  if(!h.members.has(r.actor))h.members.set(r.actor,new Set());
  h.members.get(r.actor).add(readableItem(r.weapon));
}
function summarizeHunt({id,members,segments,rooms,roomKeys,actors,supportByActor,caves,complete,damage,excluded}){
  let ms=0,low=Infinity,high=-Infinity,area=0,coverage=0,date=0;
  let capArea=0,capCoverage=0;
  for(const r of segments.values()){ms+=r.duration||0;date=Math.max(date,r.started||r.date||0);
    const m=r.mana,cap=m?.capMean??(m?.capMin===m?.capMax?m?.capMax:null);
    if(Number.isFinite(cap)&&cap>0&&m.ms>0){
      const measured=Math.min(r.duration,m.ms);capArea+=cap*measured;capCoverage+=measured;
    }
    if(r.mana){low=Math.min(low,r.mana.capMin);high=Math.max(high,r.mana.capMax);area+=r.mana.mean*r.mana.ms;coverage+=r.mana.ms}}
  const xp=huntExperience(segments.values());
  const cap=ms>0&&capCoverage>=ms*.95?capArea/capCoverage:null;
  return {excluded,damage,dps:ms?damage*1000/ms:null,complete,actors,supportByActor,cave:[...caves].join(', '),cap,id,date,roomKeys:[...roomKeys].join(' '),rooms:[...rooms].join(', '),members,xp,ms,rate:xp!==null&&ms?xp*3600000/ms:null,low,high,avg:coverage?area/coverage:null};
}
async function visitHuntSummaries(visit,capturedOnly=false){
  let current=null;
  await visitRunIndex('hunt',null,row=>{
    if(capturedOnly&&row.source!=='Capture')return;
    if(current?.id!==row.hunt){
      if(current)visit(summarizeHunt(current));
      current=newHuntSummary(row.hunt);
    }
    addHuntRow(current,row);
  });
  if(current)visit(summarizeHunt(current));
}
function matchesHunt(h,f){
  const normalize=text=>text.toLowerCase().replace(/['’]s\b/g,'').replaceAll('_',' ').replace(/([a-z])\s+(?=\d)/g,'$1').trim();
  const has=(text,term)=>normalize(text).includes(normalize(term));
  return has([h.rooms,h.cave,h.roomKeys].join(' '),f.room)&&(!f.xp||(h.xp!==null&&h.xp>=Number(f.xp)))&&
    ((!f.low&&!f.high)||(Number.isFinite(h.low)&&(!f.low||h.high>=Number(f.low))&&(!f.high||h.low<=Number(f.high))))&&
    ((!f.actor&&!f.weapon)||[...h.members].some(([name,weapons])=>has(name,f.actor)&&[...weapons].some(w=>has(w,f.weapon))));
}
let searchGeneration=0,huntLimit=30;
async function listHunts(reset){
  const token=++searchGeneration,form=$('huntFilters'),f=Object.fromEntries(new FormData(form));if(reset)huntLimit=30;else huntLimit+=30;
  if(f.low&&f.high&&Number(f.low)>Number(f.high)){$('huntMatches').textContent='Enter a maximum mana at least as large as the minimum.';return}
  const best=[];let count=0;
  const score=h=>h[f.order==='heading'?'date':f.order]??-Infinity;
  const fields=[h=>h.date||null,h=>h.cave,h=>h.xp,h=>h.rate,h=>Number.isFinite(h.low)?h.low:null,h=>h.avg,h=>[...h.members.keys()].sort().join(' / ')];
  const fallback=(a,b)=>score(b)-score(a)||b.date-a.date||a.id.localeCompare(b.id);
  $('huntMatches').textContent='Searching hunts…';
  await visitHuntSummaries(h=>{
    if(!matchesHunt(h,f))return;
    count++;best.push(h);sortedBy('huntList',best,fields,fallback);
    if(best.length>huntLimit)best.pop();
  });
  if(token!==searchGeneration)return;
  const box=$('huntList');box.replaceChildren();$('moreHunts').hidden=count<=huntLimit;
  $('huntMatches').textContent=count?best.length+' of '+count+' hunts':'No matching hunts. Clear filters or record a hunt with the meter connected.';
  if(!count){$('huntDetails').replaceChildren();detailVersion++;return}
  const number=v=>v==null?'—':format(v);
  metricTable(box,['Hunt','Cave','Kill XP','XP / hr','Max mana','Avg. current mana','Party and weapons','Compare'],best.map(h=>[
    h.date?new Date(h.date).toLocaleString():'Legacy hunt',h.cave||'—',number(h.xp),number(h.rate),
    Number.isFinite(h.low)?number(h.low)+(h.high!==h.low?'–'+number(h.high):''):'—',number(h.avg),
    [...h.members].map(([name,ws])=>name+' · '+[...ws].join(' / ')).join('\n'),'']),{key:'huntList',skip:[7],descending:[0,2,3,4,5],refresh:()=>{
      const select=form.elements.order,order=ledgerOrders.get('huntList');
      let custom=select.querySelector('option[value="heading"]');
      if(!custom){custom=new Option('','heading');select.add(custom)}
      custom.textContent=box.querySelectorAll('th')[order.col].textContent+' '+(order.desc?'↓':'↑');
      select.value='heading';return listHunts(true).catch(fail);
    }});
  [...box.querySelectorAll('tbody tr')].forEach((row,i)=>{const list=row.cells[6],text=list.textContent;
    for(const side of ['A','B']){
      const pick=document.createElement('button');pick.disabled=!!best[i].excluded;pick.title=pick.disabled?'Tiger Palace hunts are archived separately.':'';pick.textContent='Set '+side;pick.setAttribute('aria-label','Set hunt '+side+' to '+row.cells[0].textContent);pick.onclick=()=>pickHunt(side,best[i]);row.cells[7].append(pick)
    }
    if(best[i].members.size>2){const d=document.createElement('details'),title=document.createElement('summary'),items=document.createElement('p');
      d.className='partyLoadout';title.textContent=best[i].members.size+' members · view weapons';items.textContent=text;d.append(title,items);list.replaceChildren(d)}
    const b=document.createElement('button');b.textContent=row.cells[0].textContent;b.onclick=async()=>{try{await showHunt(best[i].id);$('huntDetails').focus();$('huntDetails').scrollIntoView({block:'start'})}catch(e){fail(e)}};row.cells[0].replaceChildren(b)});
}
$('huntFilters').onsubmit=e=>{e.preventDefault();$('huntDetails').replaceChildren();detailVersion++;listHunts(true).catch(fail)};
$('huntFilters').onreset=()=>{$('huntFilters').elements.order.querySelector('option[value=heading]')?.remove();ledgerOrders.delete('huntList');queueMicrotask(()=>listHunts(true).catch(fail))};

$('huntFilters').elements.order.onchange=e=>{if(e.target.value!=='heading'){ledgerOrders.delete('huntList');e.target.querySelector('option[value=heading]')?.remove()}listHunts(true).catch(fail)};
