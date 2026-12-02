// Group indexed character records into hunts, counting shared segment measurements once.
function meetsHuntMinimum(duration){
  return Number.isFinite(duration)&&duration>=15*60000;
}
function meetsPartyRankMinimum(confirmedSentryMs){
  return Number.isFinite(confirmedSentryMs)&&confirmedSentryMs>=10*60000;
}
function partyRankClock(hunt,metric){
  return metric==='sentryMs'?hunt.sentryMs:hunt.confirmedSentryMs;
}
const rankMetricNames={dps:'Sentry DPS',totalDps:'Total DPS',xp:'Total kill XP',rate:'Kill XP/hour',sentryMs:'Sentry Room time'};
function partyRankExplanation(metric,weighted=false){
  if(metric==='sentryMs')return '#1 spent the longest in Sentry Rooms. All recorded visits count, including idle time.';
  const definitions={
    rate:'Party kill XP divided by captured hunt hours.',
    dps:'Party damage in confirmed Sentry Rooms divided by seconds in those rooms.',
    totalDps:'Party damage across all rooms divided by captured hunt seconds, including idle time.',
    xp:'All kill XP the party earned during the captured hunt.'
  };
  return '#1 has the highest '+rankMetricNames[metric]+(weighted?' per 1M Sonia max mana':'')+'. '+definitions[metric];
}
function rememberMemberModel(models,row,time){
  let model=models.get(row.actor);
  if(!model){model={};models.set(row.actor,model)}
  rememberBagReading(model,row,time);
  if(row.role&&time>=(model.roleTime??-Infinity)){model.role=row.role;model.roleTime=time}
  if(row.portrait&&time>=(model.portraitTime??-Infinity)){model.portrait=row.portrait;model.portraitTime=time}
}
const targetRuleLabels=new Map([['boss','Boss'],['highest','Highest Vita'],['lowest','Lowest Vita'],['marked','Finish Marked'],['quest','Quest Target']]);
function addTargetReading(readings,row){
  function add(rules,offset,note=''){
    if(!Array.isArray(rules)||!rules.every(rule=>targetRuleLabels.has(rule)))return;
    const label=[...rules.map(rule=>targetRuleLabels.get(rule)),'Nearest'].join(' → ')+note;
    readings.set(row.segment+'|'+label,{offset,label});
  }
  if(row.targetingNote){
    const historical=row.targetingNote.source==='player';
    const at=historical?-1:(row.targetingNote.observedAt-row.started);
    add(row.targetingNote.rules,Number.isFinite(at)?at:0,historical?' (player-confirmed)':' (observed during hunt)');
  }
  add(row.targetRules,row.offsetMs??0);
}
function huntTargetingText(readings){
  const labels=[];
  for(const {label} of [...readings.values()].sort((a,b)=>a.offset-b.offset)){
    if(labels.at(-1)!==label)labels.push(label);
  }
  return 'Targeting · '+(labels.join('  /  ')||'Not recorded');
}
function addSegmentAmberTypes(totals,segment){
  let identified=0;
  for(const [type,amount] of Object.entries(segment.amberTypes||{})){
    if(!Object.hasOwn(rawAmberLabels,type)||!Number.isSafeInteger(amount)||amount<=0)continue;
    totals[type]=(totals[type]??0)+amount;identified+=amount;
  }
  if(segment.ambers>identified)totals.unrecorded=(totals.unrecorded??0)+segment.ambers-identified;
}
// Each segment repeats its loot counters on every actor row.
function huntLootTotals(segments){
  let ambers=0,rawGold=0,gatheredGold=0,count=0;
  const amberTypes={};
  for(const segment of segments){
    count++;
    addSegmentAmberTypes(amberTypes,segment);
    ambers=ambers!==null&&Number.isFinite(segment.ambers)?ambers+segment.ambers:null;
    gatheredGold=gatheredGold!==null&&Number.isFinite(segment.gatheredGold)?gatheredGold+segment.gatheredGold:null;
    rawGold=rawGold!==null&&Number.isFinite(segment.rawGold)?rawGold+segment.rawGold:null;
  }
  return {ambers:count?ambers:null,amberTypes,rawGold:count?rawGold:null,gatheredGold:count?gatheredGold:null};
}
const lootMetrics=[
  ['ambers','Amber drops',null,'Raw ambers of all colors, counted by quantity.'],
  ['gatheredGold','Gold gathered','raw-gold','Gold credited by kills, chests and automatic loot sales during this capture.']
];
const lootNumber=new Intl.NumberFormat();
function amberDrops({ambers,amberTypes}){
  const drops=[];
  let identified=0;
  for(const [type,label] of Object.entries(rawAmberLabels)){
    const amount=amberTypes?.[type];
    if(!Number.isSafeInteger(amount)||amount<=0)continue;
    drops.push({type,label,amount});
    identified+=amount;
  }
  const unrecorded=Math.max(amberTypes?.unrecorded??0,(ambers??0)-identified);
  if(unrecorded>0)drops.push({type:null,label:'Type unrecorded',amount:unrecorded});
  return drops;
}
function amberBreakdown(hunt){
  return amberDrops(hunt).map(({label,amount})=>label+' × '+lootNumber.format(amount)).join(' · ');
}
function renderAmberDrops(detail,hunt){
  const drops=amberDrops(hunt);
  const counts=drops.map(({type,amount})=>type+'='+amount).join(',');
  if(detail.dataset.counts===counts)return;
  detail.dataset.counts=counts;
  detail.hidden=!drops.length;
  detail.replaceChildren(...drops.map(({type,label,amount})=>{
    const item=document.createElement('span'),quantity=document.createElement('strong');
    if(type){
      const image=document.createElement('img');
      image.src='icons/'+type+'.png';image.alt='';
      item.append(image);
    }
    quantity.textContent='× '+lootNumber.format(amount);
    item.append(document.createTextNode(type?label+' amber':label),quantity);
    return item;
  }));
}
const minimizedHuntLoot=new Set();
function renderHuntLoot(root,hunt,archiveKey){
  if(!root.children.length){
    const heading=document.createElement('summary'),list=document.createElement('dl');
    heading.textContent='Loot';root.append(heading,list);
    for(const [key,label,icon,description] of lootMetrics){
      const row=document.createElement('div'),term=document.createElement('dt'),amount=document.createElement('dd');
      if(icon){
        const image=document.createElement('img');image.src='icons/'+icon+'.png';image.alt='';
        term.append(image);
      }
      const caption=document.createElement('span');caption.textContent=label;term.title=description;term.append(caption);
      row.append(term,amount);list.append(row);
      if(key==='ambers'){
        const detail=document.createElement('dd');detail.className='amberBreakdown';row.append(detail);
      }
    }
    // Archive refreshes recreate cards and comparison rows. Restore each disclosure independently.
    root.open=!minimizedHuntLoot.has(archiveKey);
    if(archiveKey){
      root.ontoggle=()=>{
        if(!root.isConnected)return;
        if(root.open)minimizedHuntLoot.delete(archiveKey);else minimizedHuntLoot.add(archiveKey);
      };
    }
  }
  const list=root.lastElementChild;
  lootMetrics.forEach(([key,label,,description],i)=>{
    const row=list.children[i],amount=row.children[1];
    const killsOnly=key==='gatheredGold'&&!Number.isFinite(hunt.gatheredGold)&&Number.isFinite(hunt.rawGold);
    if(key==='gatheredGold'){
      const term=row.children[0];
      term.lastElementChild.textContent=killsOnly?'Gold from kills':label;
      term.title=killsOnly?'This capture recorded direct kill payouts only.':description;
      if(Number.isFinite(hunt.gatheredGold)&&Number.isFinite(hunt.rawGold)){
        term.title=lootNumber.format(hunt.rawGold)+' from kills · '+lootNumber.format(hunt.gatheredGold-hunt.rawGold)+' from chests and automatic loot sales';
      }
    }
    const value=killsOnly?hunt.rawGold:hunt[key];
    const text=Number.isFinite(value)?lootNumber.format(value):'Not recorded';
    if(amount.textContent!==text)amount.textContent=text;
    if(key==='ambers')renderAmberDrops(row.lastElementChild,hunt);
  });
}
function newHuntSummary(id){
  return {id,targetReadings:new Map(),members:new Map(),models:new Map(),segments:new Map(),rooms:new Set(),roomKeys:new Set(),actors:new Map(),supportByActor:new Map(),caves:new Set(),complete:false,damage:0,ended:0,
    standardDamage:0,standardComplete:true,sentryOnly:false,sentry:{damage:0,actors:new Map(),supportByActor:new Map(),weapons:new Map()}};
}
function addHuntRow(h,r){
  addTargetReading(h.targetReadings,r);
  h.excluded||=isPalaceRun(r);
  h.sentryOnly||=r.archiveSentryOnly===true;
  if(r.sentryRoom&&r.effectiveUnavailable)h.sentry.incomplete=true;
  const standard=r.standardDamage??(r.sentryRoom===true&&!r.sentryDamageUnavailable?r.damage:null);
  if(Number.isFinite(standard))h.standardDamage+=standard;
  else if(r.duration>0)h.standardComplete=false;
  h.ended=Math.max(h.ended,r.date||0);
  const key=r.segment||(r.source==='Capture'?r.id.slice(0,-(r.actor.length+1)):r.hunt);
  let segment=h.segments.get(key);
  if(!segment){
    segment={listed:new Set(),measured:new Set()};
    h.segments.set(key,segment);
  }
  if(r.mobDebuffs)segment.mobDebuffs=fullestDebuffCheckpoint(segment.mobDebuffs,r.mobDebuffs);
  if(Number.isSafeInteger(r.size)&&r.size>0){
    if(segment.size===undefined)segment.size=r.size;
    else if(segment.size!==r.size)segment.size=null;
  }
  if(r.lineup&&segment.lineup!==r.lineup){
    segment.lineup=r.lineup;
    for(const name of r.lineup.split(' / ').filter(Boolean))segment.listed.add(name);
  }
  const sentryMs=recordedSentryMs(r),support=archivedSupportDamage(r);
  if(sentryMs>0&&(r.effectiveUnavailable||!r.sentryDamageUnavailable)){
    segment.confirmedSentryMs=Math.max(segment.confirmedSentryMs||0,sentryMs);
    const totals=h.sentry.effectiveActors??=new Map();
    const amount=effectiveValue(r)??NaN;
    totals.set(r.actor,(totals.get(r.actor)??0)+amount);
    h.sentry.effectiveDamage=(h.sentry.effectiveDamage??0)+amount;
  }
  if(sentryMs>0&&!r.sentryDamageUnavailable){
    if(Number.isFinite(r.damage)){
      const sentry=h.sentry;
      sentry.damage+=r.damage;
      sentry.actors.set(r.actor,(sentry.actors.get(r.actor)||0)+r.damage);
      const previous=sentry.supportByActor.has(r.actor)?sentry.supportByActor.get(r.actor):0;
      sentry.supportByActor.set(r.actor,addSupportDamage(previous,support));
      if(identifiedPartyWeapon(r.weapon)){
        if(!sentry.weapons.has(r.actor))sentry.weapons.set(r.actor,new Set());
        sentry.weapons.get(r.actor).add(readableItem(r.weapon));
      }
    }
  }
  // Discard the heavy combat stats as soon as the cursor advances.
  if(segment.duration==null||r.duration>=segment.duration)Object.assign(segment,{
    room:r.room,cave:r.cave,duration:r.duration,sentryMs,kills:r.kills,ambers:r.ambers,amberTypes:r.amberTypes,rawGold:r.rawGold,gatheredGold:r.gatheredGold,xp:r.xp,charmXp:r.charmXp,mana:r.mana,started:r.started,date:r.date
  });
  segment.hasDamage||=r.damage>0;
  if(r.control)segment.control=r.control;
  if(r.source==='Capture'&&r.huntComplete===true){
    h.complete=true;
    if(r.endXpBar)h.endXpBar=r.endXpBar;
  }
  const previous=h.supportByActor.has(r.actor)?h.supportByActor.get(r.actor):0;
  h.supportByActor.set(r.actor,addSupportDamage(previous,support));
  h.damage+=r.damage;h.actors.set(r.actor,(h.actors.get(r.actor)||0)+r.damage);
  if(r.cave||r.room||r.roomName)h.caves.add(caveLabel(r.room,r.cave,r.roomName));
  if(r.room){
    h.roomKeys.add(r.room);
    h.rooms.add(roomLabel(r.room,r.cave,r.roomName));
  }
  if(['Troops','Spirits','Shared venom'].includes(r.actor)||
    (['Ally','Unassigned'].includes(r.role)&&!segment.listed.has(r.actor)))return;
  rememberMemberModel(h.models,r,r.offsetMs??((r.date||0)-(r.started||0)));
  addBagObservation(h.models.get(r.actor),r);
  if(Number.isFinite(r.damage))segment.measured.add(r.actor);
  if(!h.members.has(r.actor))h.members.set(r.actor,new Set());
  h.members.get(r.actor).add(readableItem(r.weapon));
}
function summarizeHunt({id,targetReadings,members,models,segments,rooms,roomKeys,actors,supportByActor,caves,complete,endXpBar,damage,excluded,ended,sentry,sentryOnly,standardDamage,standardComplete}){
  let ms=0,low=Infinity,high=-Infinity,area=0,coverage=0,date=0;
  let capArea=0,capCoverage=0,sentryCapArea=0,sentryCapCoverage=0,confirmedSentryMs=0;
  const debuffs={observedMs:0,anyMs:0,effects:Object.create(null)};
  for(const r of segments.values()){ms+=r.duration||0;date=Math.max(date,r.started||r.date||0);
    const d=r.mobDebuffs;
    if(d&&Number.isFinite(d.observedMs)&&Number.isFinite(d.anyMs)&&d.anyMs>=0&&d.anyMs<=d.observedMs){
      debuffs.observedMs+=d.observedMs;debuffs.anyMs+=d.anyMs;
      for(const [name,time] of Object.entries(d.effects||{})){
        if(Number.isFinite(time)&&time>0&&time<=d.anyMs)debuffs.effects[name]=(debuffs.effects[name]||0)+time;
      }
    }
    confirmedSentryMs+=r.confirmedSentryMs||0;
    const m=r.mana,cap=m?.capMean??(m?.capMin===m?.capMax?m?.capMax:null);
    if(Number.isFinite(cap)&&cap>0&&m.ms>0){
      const measured=Math.min(r.duration,m.ms);capArea+=cap*measured;capCoverage+=measured;
      const sentryMeasured=Math.min(r.confirmedSentryMs||0,measured);
      sentryCapArea+=cap*sentryMeasured;sentryCapCoverage+=sentryMeasured;
    }
    if(r.mana){low=Math.min(low,r.mana.capMin);high=Math.max(high,r.mana.capMax);area+=r.mana.mean*r.mana.ms;coverage+=r.mana.ms}}
  const xp=huntExperience(segments.values()),rankXp=huntExperience(segments.values(),true);
  const incompleteMembers=new Set();
  for(const segment of segments.values())for(const name of segment.listed){
    if(segment.measured.has(name))continue;
    if(!members.has(name))members.set(name,new Set());
    members.get(name).add('Unknown weapon');
    if(segment.duration>0)incompleteMembers.add(name);
  }
  const cap=ms>0&&capCoverage>=ms*.95?capArea/capCoverage:null;
  const sentryMs=totalSentryMs(segments.values());
  const sentryDamage=!sentry.incomplete&&confirmedSentryMs>0&&sentry.actors.size?sentry.damage:null;
  const sentryDps=sentryDamage!==null?sentryDamage*1000/confirmedSentryMs:null;
  const sentryCap=confirmedSentryMs>0&&sentryCapCoverage>=confirmedSentryMs*.95?sentryCapArea/sentryCapCoverage:null;
  const sentryDpsPerMana=sentryDps!==null&&sentryCap!==null?sentryDps*1e6/sentryCap:null;
  const damageMs=sentryOnly?confirmedSentryMs:ms;
  const standardDps=standardComplete&&ms>0?standardDamage*1000/ms:null;
  return {...huntLootTotals(segments.values()),targeting:huntTargetingText(targetReadings),mobDebuffs:debuffs.observedMs?debuffs:null,endXpBar,standardDps,sentry,sentryOnly,damageMs,sentryDamage,sentryDps,sentryDpsPerMana,sentryCap,confirmedSentryMs,sentryMs,sentryPct:sentryPercent(sentryMs,ms),excluded,ended,models,damage,dps:damageMs?damage*1000/damageMs:null,complete,actors,supportByActor,cave:[...caves].join(', '),cap,id,date,roomKeys:[...roomKeys].join(' '),rooms:[...rooms].join(', '),members,incompleteMembers,xp,ms,rankXp,rankRate:rankXp!==null&&ms?rankXp*3600000/ms:null,rate:xp!==null&&ms?xp*3600000/ms:null,low,high,avg:coverage?area/coverage:null};
}
const cachedHuntSummaries=new Map();
async function visitHuntSummaries(visit,capturedOnly=false,options={}){
  await visitCompactEvidenceHunts((rows,meta)=>{
    let cached=cachedHuntSummaries.get(meta.id);
    if(cached?.revision!==meta.revision){
      cached={revision:meta.revision,views:new Map()};
      cachedHuntSummaries.set(meta.id,cached);
    }
    if(!cached.views.has(capturedOnly)){
      const hunt=newHuntSummary(meta.id);
      hunt.excluded=meta.excluded;
      let hasRows=false;
      for(const row of rows){
        if(capturedOnly&&row.source!=='Capture')continue;
        hasRows=true;
        addHuntRow(hunt,row);
      }
      cached.views.set(capturedOnly,hasRows?[summarizeHunt(hunt),hunt.segments]:null);
    }
    const summary=cached.views.get(capturedOnly);
    if(summary)visit(...summary);
  },{includeExcluded:true,...options});
}

function rankedHuntRoster(h,sentryOnly=h.sentryOnly){
  return [...h.members].map(([name,items])=>{
    const damage=h.actors.get(name);
    const measured=sentryOnly&&h.sentry?.actors.has(name)&&h.confirmedSentryMs>0&&!(hideOverkill&&Number.isNaN(h.sentry.effectiveActors?.get(name)));
    const dps=sentryOnly?(measured?h.sentry.actors.get(name)*1000/h.confirmedSentryMs:null):
      Number.isFinite(damage)&&h.damageMs>0&&!h.incompleteMembers.has(name)?damage*1000/h.damageMs:null;
    const model=h.models.get(name);
    const effectiveDamage=h.sentry?.effectiveActors?.get(name);
    return {name,items:[...items],dps,...(sentryOnly&&{damage:h.sentry.actors.get(name),effectiveDamage,
      effectiveDps:Number.isFinite(effectiveDamage)&&h.confirmedSentryMs>0?effectiveDamage*1000/h.confirmedSentryMs:null}),role:model?.role,portrait:model?.portrait,bagItems:model?.bagItems};
  }).sort((a,b)=>(b.dps??-1)-(a.dps??-1)||a.name.localeCompare(b.name));
}
