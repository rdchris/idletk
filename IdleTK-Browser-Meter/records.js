let bestVersion=0,bestLimit=50,recordHuntCache=new Map();
let recordScope='recruits',recordActorName='';
const minimumRecordSeconds=60;

const recordDebuffSkills=new Set(['Scourge','Vex','Ju Jak Curse','Requiem','Awe']);
const recordOtherSupportSkills=new Set(['Valor',"Hyun Moo's Revival",'Hyun Moo Spite','Wind Master','Retribution','Inspire']);

// Read the shares already transferred to this actor by splitSupport. Uptime and
// cast-impact counters overlap these shares and cannot establish extra damage.
function recordDebuffDamage(row,support){
  if(support===0)return 0;
  if(support===null||!row.stats?.skills)return null;
  let named=0,debuff=0;
  for(const [label,source] of Object.entries(row.stats.skills)){
    if(!source.damage)continue;
    if(label.startsWith('Skill support · ')){
      const skill=label.slice('Skill support · '.length);
      if(recordDebuffSkills.has(skill))debuff+=source.damage;
      else if(!recordOtherSupportSkills.has(skill))return null;
    }else if(label.startsWith('Weapon support · ')){
      const {id}=tierWeaponBucket(label);
      if(tierDebuffLabel(id)||id==='musical_charm')debuff+=source.damage;
      else if(id!=='spectral_leaf'&&id!=='wisdom_of_the_ages')return null;
    }else continue;
    named+=source.damage;
  }
  return named===support?debuff:null;
}

function collectHuntRecords(rows,excluded=false){
  const records=new Map(),rooms=new Map(),segments=new Map(),members=new Map(),players=new Set();
  let date=Infinity,cave='';
  for(const r of rows){
    if(r.source!=='Capture')continue;
    const player=r.player||r.xpProgress?.player;
    if(player)players.add(player);
    if(r.role==='Player'&&r.actor)players.add(r.actor);
    for(const name of (r.lineup||'').split(' / ').filter(Boolean)){
      if(!members.has(name)&&evidenceActor({actor:name}))members.set(name,{});
    }
    const start=r.started??r.date;
    if(Number.isFinite(start))date=Math.min(date,start);
    if(!cave&&r.cave)cave=caveLabel(r.room,r.cave,r.roomName);
    if(r.duration)addReportSegment(segments,r.segment||r.id.slice(0,-(r.actor.length+1)),r);
    if(!evidenceActor(r))continue;
    rememberMemberModel(members,r,r.date||0);
    const ms=archiveDamageMs(r);
    if(excluded||!(ms>0)||!Number.isFinite(r.damage))continue;
    addRoomChoice(rooms,r);
    const cap=stableMana(r),key=JSON.stringify([r.actor,r.weapon,r.kit,r.room,r.cave,r.size,cap]);
    if(!records.has(key))records.set(key,{name:r.actor,weapon:r.weapon,kit:r.kit,room:r.room,cave:r.cave,
      roomName:r.roomName,size:r.size,cap,ms:0,damage:0,support:0,debuff:0,proc:0,area:0,coverage:0});
    const t=records.get(key);
    t.ms+=ms;t.damage+=r.damage;
    const support=archivedSupportDamage(r);
    t.support=addSupportDamage(t.support,support);
    t.debuff=addSupportDamage(t.debuff,recordDebuffDamage(r,support));
    t.proc+=(r.stats?.procs?.natural?.damage||0)+(r.stats?.procs?.forced?.damage||0);
    addBagObservation(t,r);
    if(r.mana?.ms&&Number.isFinite(r.mana.mean)){t.area+=r.mana.mean*r.mana.ms;t.coverage+=r.mana.ms}
  }
  if(!players.size)for(const name of members.keys())if(isSoniaName(name))players.add(name);
  for(const name of players)if(!members.has(name))members.set(name,{role:'Player'});
  const duration=[...segments.values()].reduce((ms,segment)=>ms+segment.ms,0);
  return {records:[...records.values()],rooms,members,players,excluded,date:Number.isFinite(date)?date:null,cave,
    sentryPct:sentryPercent(totalSentryMs(segments.values()),duration)};
}

function betterRecord(candidate,prior,rank){
  return !prior||candidate[rank]>prior[rank]||(candidate[rank]===prior[rank]&&
    (candidate.ms>prior.ms||(candidate.ms===prior.ms&&candidate.date>prior.date)));
}

function buildRecruitPowerRankings(hunts){
  const bests=new Map();
  for(const [id,hunt] of hunts){
    for(const r of hunt.records){
      if(hunt.players.has(r.name)||r.ms<minimumRecordSeconds*1000||!identifiedPartyWeapon(r.weapon))continue;
      const weapon=rankWeapon(r.weapon).label,key=JSON.stringify([r.name,weapon]);
      const score={...r,weapon,dps:1000*r.damage/r.ms,date:hunt.date,hunt:id};
      if(Number.isFinite(score.dps)&&betterRecord(score,bests.get(key),'dps'))bests.set(key,score);
    }
  }
  return [...bests.values()].sort((a,b)=>b.dps-a.dps||a.name.localeCompare(b.name)||a.weapon.localeCompare(b.weapon));
}

function renderRecruitPowerRankings(hunts){
  const ranked=buildRecruitPowerRankings(hunts),root=$('recruitPowerTable');
  $('recruitPowerStatus').textContent=ranked.length?'':'No recruit and weapon combinations have a qualifying DPS reading yet.';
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

// Keep attendance independent of score eligibility. A hunt can have several setups or no timed reading.
function buildRecordBoard(hunts,{main,actor,rank,basis,room,weapon,min,credit='total'}){
  const members=new Map(),history=[];
  for(const [id,hunt] of hunts){
    const present=[];
    for(const [name,model] of hunt.members){
      if(hunt.players.has(name)!==main||(actor&&name!==actor))continue;
      present.push(name);
      let member=members.get(name);
      if(!member){member={name,hunts:0,best:null};members.set(name,member)}
      member.hunts++;
      if(model.role&&(!member.role||model.roleTime>=member.roleTime)){
        member.role=model.role;member.roleTime=model.roleTime??0;
      }
      if(model.portrait&&(!member.portrait||model.portraitTime>=member.portraitTime)){
        member.portrait=model.portrait;member.portraitTime=model.portraitTime;
      }
    }
    if(!present.length)continue;
    let best=null;
    for(const r of hunt.records){
      if(hunt.players.has(r.name)!==main||(actor&&r.name!==actor)||r.ms<min||
        (room&&r.room!==room)||(weapon&&r.weapon!==weapon))continue;
      let damage=r.damage;
      if(credit!=='total'){
        if(r.support===null||(credit==='debuffs'&&r.debuff===null))continue;
        damage-=r.support;
        if(credit==='debuffs')damage+=r.debuff;
      }
      const dps=1000*damage/r.ms,mana=basis==='cap'?r.cap:r.coverage>=.95*r.ms?r.area/r.coverage:null;
      const debuffDps=r.debuff===null?null:1000*r.debuff/r.ms;
      const score={...r,dps,debuffDps,mana,ratio:mana>0?dps*1e6/mana:null,date:hunt.date,hunt:id};
      if(!Number.isFinite(score[rank]))continue;
      const member=members.get(r.name);
      if(betterRecord(score,member.best,rank))member.best=score;
      if(betterRecord(score,best,rank))best=score;
    }
    if(main||actor)history.push({id,date:hunt.date,cave:hunt.cave,names:present,best,excluded:hunt.excluded,sentryPct:hunt.sentryPct});
  }
  const ranked=[...members.values()].sort((a,b)=>compareValues(a.best?.[rank],b.best?.[rank],true)||a.name.localeCompare(b.name));
  return {ranked,history};
}

function renderRecruitBests(root,ranked,rank){
  root.className='recordGrid';
  const unit=rank==='dps'?'DPS':'DPS per 1M mana';
  for(const member of ranked.slice(0,bestLimit)){
    const link=lineupElement(root,'a','recordCard');
    link.href='#records/recruits/'+encodeURIComponent(member.name);
    link.append(memberAvatar(member,profiles.get(member.name),undefined,false));
    const identity=lineupElement(link,'span');
    lineupElement(identity,'strong','',member.name);
    const count=member.hunts+(member.hunts===1?' hunt':' hunts');
    lineupElement(identity,'small','',[member.role,count].filter(Boolean).join(' · '));
    lineupElement(link,'span','recordArrow','›').setAttribute('aria-hidden','true');
    const score=lineupElement(link,'span','recordScore'),r=member.best;
    lineupElement(score,'b','',r?format(r[rank])+' '+unit:'No qualifying reading');
    if(r){
      lineupElement(score,'small','',[readableItem(r.weapon),caveLabel(r.room,r.cave,r.roomName)].join(' · '));
      if(r.debuffDps>0)lineupElement(score,'small','',format(r.debuffDps)+' debuff DPS');
    }
  }
  if(!ranked.length)root.textContent='No recruits in the recorded hunts yet.';
  return ranked.length;
}

function renderRecordHistory(root,history,rank,main){
  root.className='tablewrap';
  if(!history.length){root.textContent='No recorded hunts for this character yet.';return 0}
  const numeric=n=>Number.isFinite(n)?format(n):'—';
  const fields=[h=>h.date,h=>h.best?.dps,h=>h.best?.ratio,h=>h.best?.debuffDps,h=>h.best?.weapon,
    h=>h.best?roomLabel(h.best.room,h.best.cave,h.best.roomName):h.cave,h=>h.best?.ms,
    h=>h.best?.size,h=>h.best?h.best.proc*1000/h.best.ms:null,h=>h.best?.mana,h=>h.sentryPct];
  const rows=sortedBy('recordHistory',history,fields,(a,b)=>(b.date??0)-(a.date??0)||a.id.localeCompare(b.id)).slice(0,bestLimit);
  metricTable(root,['Hunt','DPS','DPS per 1M mana','Debuff DPS','Weapon / kit','Room','Seconds','Party size','Weapon proc DPS','Poet mana','Hunt Sentry time'],rows.map(h=>{
    const r=h.best;
    return ['',numeric(r?.dps),numeric(r?.ratio),numeric(r?.debuffDps),r?[readableItem(r.weapon),r.kit].filter(Boolean).join(' · '):h.excluded?'Excluded from rankings':'No qualifying reading',
      fields[5](h)||'—',numeric(r?r.ms/1000:null),r?.size||'—',numeric(fields[8](h)),numeric(r?.mana),formatSentryPercent(h.sentryPct)];
  }),{key:'recordHistory',initial:{col:0,desc:true},descending:[0,1,2,3,6,7,8,9,10],refresh:renderRecordPage});
  const body=root.querySelector('tbody');
  for(const [i,h] of rows.entries()){
    const cell=body.rows[i].cells[0],r=h.best;
    const link=lineupElement(cell,'a','recordHuntLink',h.date==null?'Open hunt':huntDateFormat.format(h.date));
    link.href='#history/hunt/'+encodeURIComponent(h.id);
    if(main)lineupElement(cell,'small','',r?.name||h.names.join(', '));
    if(r&&isSoniaName(r.name))body.rows[i].cells[4].append(soniaBagBadge(r.bagItems));
    if(r)body.rows[i].cells[rank==='dps'?1:2].classList.add('recordMetric');
  }
  return history.length;
}

function renderRecordPage(){
  const main=recordScope==='poet',actor=recordActorName,overview=!main&&!actor;
  const rank=$('recordOrder').value,basis=$('recordMana').value,room=$('recordRoom').value,weapon=$('recordWeapon').value;
  const seconds=$('recordSeconds'),minimum=Math.max(minimumRecordSeconds,Number(seconds.value)||0);
  seconds.value=String(minimum);
  const filters=[room,weapon,minimum!==minimumRecordSeconds,basis!=='cap'].filter(Boolean).length;
  $('recordFilters').querySelector('summary').textContent='Record filters'+(filters?' ('+filters+')':'');
  const credit=$('recordCredit').value;
  const {ranked,history}=buildRecordBoard(recordHuntCache,{main,actor,rank,basis,room,weapon,min:minimum*1000,credit});
  const root=$('recordTable');
  root.replaceChildren();
  const count=overview?renderRecruitBests(root,ranked,rank):renderRecordHistory(root,history,rank,main);
  const best=ranked[0]?.best;
  const peak=best?'All-time best '+format(best[rank])+(rank==='dps'?' DPS':' DPS per 1M mana')+' · ':'';
  $('recordNote').textContent=overview?'Select a recruit to see every recorded hunt.':peak+count+
    (count===1?' recorded hunt.':' recorded hunts.')+' Each hunt shows its best qualifying setup.';
  if(credit==='debuffs')$('recordNote').textContent+=' Debuff DPS is the extra damage this character enabled on traced hits. Rankings require a recorded debuff breakdown.';
  $('recordMore').hidden=count<=bestLimit;
  $('recordMore').textContent=overview?'Show more recruits':'Show more hunts';
}

async function loadRecordHunts(){
  const version=++bestVersion,next=new Map();
  await visitCompactEvidenceHunts((rows,meta)=>{
    const saved=recordHuntCache.get(meta.id);
    const hunt=saved?.revision===meta.revision?saved:{...collectHuntRecords(rows,meta.excluded),revision:meta.revision};
    next.set(meta.id,hunt);
  },{includeExcluded:true});
  if(version!==bestVersion)return null;
  recordHuntCache=next;
  return next;
}

async function loadBests(){
  const hunts=await loadRecordHunts();
  if(!hunts)return;
  const rooms=new Map(),weapons=new Set();
  for(const hunt of hunts.values()){
    for(const [key,labels] of hunt.rooms){
      if(!rooms.has(key))rooms.set(key,new Set());
      for(const label of labels)rooms.get(key).add(label);
    }
    for(const r of hunt.records)if(r.weapon)weapons.add(r.weapon);
  }
  options($('recordRoom'),roomChoices(rooms),'All rooms');
  evidenceWeapons($('recordWeapon'),[...weapons]);
  renderRecordPage();
}

async function refreshRecruitPowerRankings(){
  if($('recruit-power-rankings').hidden)return;
  const status=$('recruitPowerStatus');
  status.textContent='Reading hunt records…';
  try{
    const hunts=await loadRecordHunts();
    if(hunts)renderRecruitPowerRankings(hunts);
  }catch(error){
    status.textContent='Could not read hunt records.';
    fail(error);
  }
}

function refreshBests(){bestLimit=50;loadBests().catch(fail)}
function openRecordPage(scope,name){
  const wasActor=recordActorName;
  recordScope=scope==='poet'?'poet':'recruits';
  try{recordActorName=scope==='recruits'&&name?decodeURIComponent(name):''}catch{recordActorName=''}
  for(const [id,current] of [['recordRecruits',recordScope==='recruits'],['recordPoet',recordScope==='poet']]){
    if(current)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current');
  }
  $('recordBack').hidden=!recordActorName;
  $('recordTitle').textContent=recordScope==='poet'?'Main Poet hunts':recordActorName?recordActorName+'’s hunts':'All-time recruit bests';
  if(recordActorName||wasActor)$('recordTitle').focus({preventScroll:true});
  refreshBests();
}
for(const id of ['recordOrder','recordCredit','recordMana','recordRoom','recordWeapon','recordSeconds']){
  $(id).onchange=()=>{bestLimit=50;renderRecordPage()};
}
$('recordMore').onclick=()=>{bestLimit+=50;renderRecordPage()};
