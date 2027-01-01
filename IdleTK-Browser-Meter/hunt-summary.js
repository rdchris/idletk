// Group indexed character records into hunts, counting shared segment measurements once.
function meetsHuntMinimum(duration){
  return Number.isFinite(duration)&&duration>=15*60000;
}
function qualifiesLeaderboardDuration(ms,xpCapped=false){
  return Number.isFinite(ms)&&ms>0&&(ms>15*60000||xpCapped===true);
}
function leaderboardCapture(rows,meta){
  const durations=new Map(),sizes=new Set();
  let xpCapped=false;
  for(const row of rows){
    if(row.source!=='Capture'||!Number.isFinite(row.duration)||row.duration<=0)continue;
    const segment=row.segment||row.id?.slice(0,-(row.actor.length+1));
    if(!segment)continue;
    durations.set(segment,Math.max(row.duration,durations.get(segment)||0));
    xpCapped||=cappedHuntXp(row);
    const listed=row.lineup&&new Set(row.lineup.split(' / ').filter(Boolean)).size;
    sizes.add(row.size??(listed?listed+1:null));
  }
  const ms=[...durations.values()].reduce((sum,time)=>sum+time,0);
  const recorded=meta?.trial?.gear?.mode;
  const size=sizes.size===1?[...sizes][0]:null;
  let mode=null;
  if(recorded==='Clan hunt'||(!recorded&&size===9))mode='clan';
  else if(size===4&&(!recorded||recorded==='Fellowship'))mode='four';
  return {ms,eligible:qualifiesLeaderboardDuration(ms,xpCapped),mode};
}
const rankMetricNames={dps:'Sentry DPS',totalDps:'Total DPS',xp:'Total kill XP',rate:'XP/hour',sentryMs:'Sentry Room time'};
function partyRankExplanation(metric,weighted=false){
  if(metric==='sentryMs')return '#1 spent the longest in Sentry Rooms. All recorded visits count, including idle time.';
  const definitions={
    rate:'Party kill XP divided by captured hours.',
    dps:'Party damage in confirmed Sentry Rooms divided by seconds in those rooms.',
    totalDps:'Party damage across all rooms divided by captured hunt seconds, including idle time.',
    xp:'Party kill XP during the capture.'
  };
  return '#1 has the highest '+rankMetricNames[metric]+(weighted?' per 1M player max mana':'')+'. '+definitions[metric]+(['rate','xp'].includes(metric)?' XP and time count through the XP cap.':'');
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
function addItemDrops(totals,drops){
  if(!Array.isArray(drops))return;
  for(const drop of drops){
    if(!drop||typeof drop.id!=='string'||typeof drop.name!=='string'||!['food','items','scavenged'].includes(drop.group)||
      !Number.isSafeInteger(drop.amount)||drop.amount<=0)continue;
    const key=drop.group==='scavenged'?'scavenged:'+drop.id:drop.id;
    const total=totals.get(key);
    if(total)total.amount+=drop.amount;
    else totals.set(key,{id:drop.id,name:drop.name,group:drop.group,amount:drop.amount});
  }
}
// Each segment repeats its loot counters on every actor row.
function huntLootTotals(segments){
  let ambers=0,rawGold=0,gatheredGold=0,count=0;
  const amberTypes={},lootDrops=new Map();
  let dropCapture=true;
  for(const segment of segments){
    count++;
    addSegmentAmberTypes(amberTypes,segment);
    dropCapture&&=Array.isArray(segment.lootDrops);
    addItemDrops(lootDrops,segment.lootDrops);
    ambers=ambers!==null&&Number.isFinite(segment.ambers)?ambers+segment.ambers:null;
    gatheredGold=gatheredGold!==null&&Number.isFinite(segment.gatheredGold)?gatheredGold+segment.gatheredGold:null;
    rawGold=rawGold!==null&&Number.isFinite(segment.rawGold)?rawGold+segment.rawGold:null;
  }
  return {ambers:count?ambers:null,amberTypes,lootDrops:count&&dropCapture?[...lootDrops.values()]:null,rawGold:count?rawGold:null,gatheredGold:count?gatheredGold:null};
}
const lootNumber = {format: n => meterNumber(n, 0)};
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
const huntLootOpen=new Map();
function restoreLootDisclosure(panel,key,open){
  panel.open=(key&&huntLootOpen.get(key))??open;
  if(key)panel.ontoggle=()=>{if(panel.isConnected)huntLootOpen.set(key,panel.open)};
}
const lootItemIcons=new Map();
const lootIconRetryMs=15000;
const validLootItemId=id=>typeof id==='string'&&/^[a-z0-9_]{1,64}$/.test(id);
async function loadLootItemIcon(id){
  const key='loot-icon:'+id;
  const isIcon=value=>typeof value==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value);
  const stored=await chrome.storage.local.get(key).catch(()=>({}));
  if(isIcon(stored[key]))return stored[key];
  const icon=await (typeof readGameLootIcon==='function'?readGameLootIcon(id):
    chrome.runtime.sendMessage({type:'loot-item-icon',id})).catch(()=>null);
  if(!isIcon(icon))return null;
  await chrome.storage.local.set({[key]:icon}).catch(()=>{});
  return icon;
}
function updateLootItemIcon(image){
  const id=image.dataset.lootItemId;
  let cached=lootItemIcons.get(id);
  if(!cached||(!cached.src&&Date.now()>=cached.retryAt)){
    cached={retryAt:Infinity};
    cached.result=loadLootItemIcon(id).then(src=>{cached.src=src;return src}).catch(()=>null);
    cached.result.then(()=>{cached.retryAt=Date.now()+lootIconRetryMs});
    lootItemIcons.set(id,cached);
  }
  if(image.lootIconRequest===cached)return;
  image.lootIconRequest=cached;
  cached.result.then(src=>{
    if(image.lootIconRequest!==cached || (!src&&image.hasAttribute('src')))return;
    const fallback='https://play.idletk.com/assets/inventory/items/icons/icon-'+id+'.png';
    const bundled=typeof rankWeapon==='function'&&rankWeapon(id).icon;
    image.onerror=()=>{
      image.onerror=()=>{image.hidden=true};
      if(bundled&&src)image.src='weapon-icons/'+bundled+'.png';
      else if(bundled)image.src=fallback;
      else image.hidden=true;
    };
    image.src=src??(bundled?'weapon-icons/'+bundled+'.png':fallback);
  });
}
function lootIcon(icon,id){
  const image=document.createElement('img');
  image.alt='';
  if(icon){image.src='icons/'+icon+'.png';return image}
  image.hidden=true;
  if(!validLootItemId(id))return image;
  image.dataset.lootItemId=id;
  image.onload=()=>{image.hidden=false};
  updateLootItemIcon(image);
  return image;
}
function refreshLootIcons(list){
  for(const image of list.querySelectorAll('img[data-loot-item-id]'))updateLootItemIcon(image);
}
function lootFamily(text){
  return text.replace(/^(?:(?:il|ee|sam|sa|oh|yuk|chil|pal|gu|sip)[ _-]+san[ _-]+|enchanted[ _-]+)+/i,'')
    .replace(/(?:_p+|\s*\++)$/i,'').trim();
}
function groupedLoot(drops,group){
  const families=new Map();
  for(const drop of drops??[]){
    if(drop.group!==group)continue;
    const key=lootFamily(drop.id);
    const row=families.get(key);
    if(row)row.amount+=drop.amount;
    else families.set(key,{...drop,name:lootFamily(drop.name)});
  }
  return [...families.values()].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name));
}
function trackedReadings(group){
  try{
    const saved=new Map(JSON.parse(localStorage.getItem('ledger-tracked-'+group)));
    if(group==='loot-Items'||group==='loot-Scavenged')
      return new Map([...saved].map(([key,label])=>[lootFamily(key),lootFamily(label)]));
    return saved;
  }
  catch{return new Map()}
}
function trackingCheckbox(group,key,label,header){
  const input=document.createElement('input');
  input.type='checkbox';
  input.dataset.trackKey=key;
  input.title='Track '+label+' in the '+header+' header';
  input.setAttribute('aria-label',input.title);
  input.onchange=()=>{
    const saved=trackedReadings(group);
    if(input.checked)saved.set(key,label);else saved.delete(key);
    localStorage.setItem('ledger-tracked-'+group,JSON.stringify([...saved]));
    draw(true);
  };
  return input;
}
function restoreTrackingFocus(list,key,fallback){
  if(key===undefined)return;
  const inputs=[...list.querySelectorAll('input[data-track-key]')];
  (inputs.find(input=>input.dataset.trackKey===key)||fallback).focus({preventScroll:true});
}
function renderLootList(panel,drops,empty,group,tracked){
  const list=panel.lastElementChild,rows=drops.length?drops:[empty];
  const content=JSON.stringify(rows.map(({icon,id,label,trackKey})=>[icon,id,label,trackKey]));
  if(list.dataset.content!==content){
    const focused=list.contains(document.activeElement)?document.activeElement.dataset.trackKey:undefined;
    list.dataset.content=content;
    list.replaceChildren(...rows.map(({icon,id,label,trackKey})=>{
      const row=document.createElement('li'),name=document.createElement('span');
      if(tracked&&trackKey)name.append(trackingCheckbox(group,trackKey,label,'Loot'));
      if(icon||id)name.append(lootIcon(icon,id));
      name.append(document.createTextNode(label));row.append(name,document.createElement('strong'));
      return row;
    }));
    restoreTrackingFocus(list,focused,panel.firstElementChild);
  }else if(panel.open)refreshLootIcons(list);
  rows.forEach(({trackKey,amount,multiplier},index)=>{
    const [name,quantity]=list.children[index].children;
    if(tracked&&trackKey)name.firstElementChild.checked=tracked.has(trackKey);
    quantity.hidden=!Number.isFinite(amount);
    if(!quantity.hidden){
      const value=(multiplier?'× ':'')+lootNumber.format(amount);
      if(quantity.textContent!==value)quantity.textContent=value;
    }
  });
}
function renderLootReadings(list,rows){
  const icons=JSON.stringify(rows.map(({icon,id})=>[icon,id]));
  if(list.dataset.icons!==icons){
    list.dataset.icons=icons;
    list.replaceChildren();
    for(const {icon,id} of rows){
      const item=document.createElement('span');
      item.className='lootReading';
      if(icon||id)item.append(lootIcon(icon,id));
      item.append(document.createElement('span'));
      list.append(item);
    }
  }else refreshLootIcons(list);
  rows.forEach(({label,amount},index)=>{
    const field=list.children[index].lastElementChild;
    const text=label+' '+(Number.isFinite(amount)?lootNumber.format(amount):'—');
    if(field.textContent!==text)field.textContent=text;
  });
}
// Live weapon can be the most recent proc. Only the equipped slot proves ownership.
function holdsGoblinClub(row,liveSlot=false){
  if(row.role!=='Player'||row.weaponCheck===null)return false;
  const item=liveSlot?row.equipped:row.weapon;
  const check=row.weaponCheck;
  const id=(check?.item===item&&check?.key)||item||check?.item||row.activeProc;
  return typeof id==='string'&&lootFamily(id.toLowerCase().replace(/[’']/g,'').replace(/[ -]+/g,'_'))==='goblins_club';
}
function renderHuntLoot(root,hunt,archiveKey,defaultOpen=true){
  const categories=[['Ambers','amber'],['Gold','raw-gold'],['Food','fried-egg'],['Items','relic-pouch'],['Scavenged',null]];
  const livePanel=root.id==='liveLoot';
  const showClub=livePanel?Object.values(hunt.people||{}).some(p=>p.roster&&holdsGoblinClub(p,true)):hunt.clubEquipped===true;
  if(root.children.length<2){
    if(!root.children.length){
      const heading=document.createElement('summary');
      heading.textContent='Loot';root.append(heading);
    }
    const grid=document.createElement('div');
    grid.className='huntCategoryGrid';root.append(grid);
    restoreLootDisclosure(root,archiveKey,defaultOpen);
    for(const [category,icon] of categories){
      const panel=document.createElement('details'),summary=document.createElement('summary'),label=document.createElement('span'),
        title=document.createElement('span'),caption=document.createElement('span'),count=document.createElement('strong'),list=document.createElement('ul');
      title.className='lootCategoryLabel';
      const emblem=lootIcon(icon);
      if(!icon){emblem.src='weapon-icons/goblins_club.png';emblem.hidden=false}
      title.append(emblem,caption);
      label.append(title,count);summary.append(label);panel.append(summary,list);grid.append(panel);
      list.className='lootList';
      restoreLootDisclosure(panel,archiveKey&&archiveKey+':'+category,false);
      panel.addEventListener('toggle',()=>{if(panel.open)refreshLootIcons(list)});
    }
  }
  const drops=Array.isArray(hunt.lootDrops)?hunt.lootDrops:null;
  const itemsFor=group=>drops?.filter(drop=>drop.group===group)
    .sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name))??[];
  const food=itemsFor('food'),items=groupedLoot(drops,'items'),scavenged=groupedLoot(drops,'scavenged');
  const hasKillGold=Number.isFinite(hunt.rawGold),hasGatheredGold=Number.isFinite(hunt.gatheredGold);
  const gold=hasGatheredGold?hunt.gatheredGold:hunt.rawGold;
  const goldBreakdown=[];
  if(livePanel&&hasGatheredGold)goldBreakdown.push({icon:'raw-gold',label:'Total gold',amount:gold});
  if(hasKillGold)goldBreakdown.push({icon:'raw-gold',label:'From kills',amount:hunt.rawGold});
  if(hasGatheredGold&&hasKillGold)goldBreakdown.push({icon:'raw-gold',label:'Chests and automatic sales',amount:gold-hunt.rawGold});
  const quantity=rows=>rows.reduce((total,row)=>total+row.amount,0);
  const values=[hunt.ambers,gold,drops&&quantity(food),drops&&quantity(items),scavenged.length?quantity(scavenged):null];
  const trackedSummary=[];
  let defaultSummary;
  if(livePanel){
    const labels=['Amber',hasKillGold&&!hasGatheredGold?'Kill gold':'Gold','Food','Items'];
    defaultSummary=labels.map((label,i)=>({label,amount:values[i],icon:categories[i][1]}));
  }
  const asDrops=rows=>rows.map(({id,name,amount})=>({id,label:name,amount,multiplier:true}));
  const breakdowns=[
    amberDrops(hunt).map(({type,label,amount})=>({icon:type,label:type?label+' amber':label,amount,multiplier:true})),
    goldBreakdown,asDrops(food),asDrops(items),asDrops(scavenged)
  ];
  const grid=root.lastElementChild;
  categories.forEach(([category],i)=>{
    const panel=grid.children[i],[title,count]=panel.children[0].children[0].children;
    if(category==='Scavenged'){
      panel.hidden=!showClub;
      if(!showClub)return;
    }
    const caption=title.children[1];
    const label=category==='Scavenged'?"Goblin's Club · Scavenged":category==='Gold'&&hasKillGold&&!hasGatheredGold?'Gold from kills':category;
    const observed=Number.isFinite(values[i]),value=observed?lootNumber.format(values[i]):'—';
    if(caption.textContent!==label)caption.textContent=label;
    if(count.textContent!==value){count.textContent=value;count.title=observed?'':'Not recorded'}
    const empty=category==='Scavenged'?{label:'No recorded finds'}:observed&&category==='Gold'?
      {icon:'raw-gold',label:'Gold gathered from kills, chests and automatic sales.'}:
      {label:observed?'No drops':'Not recorded'};
    const rows=breakdowns[i],group='loot-'+category;
    const tracked=livePanel?trackedReadings(group):null;
    if(tracked){
      const byKey=new Map();
      for(const row of rows){
        row.trackKey=category==='Items'||category==='Scavenged'?lootFamily(row.id):category==='Gold'?row.label:(row.id||row.icon||row.label);
        byKey.set(row.trackKey,row);
      }
      for(const [key,label] of tracked){
        let row=byKey.get(key);
        if(!row){
          const known=category!=='Gold'&&observed;
          row={trackKey:key,label,amount:known?0:null};
          if(category==='Gold')row.icon='raw-gold';
          else if(category==='Ambers'&&Object.hasOwn(rawAmberLabels,key))row.icon=key;
          else if(category==='Food'||category==='Items'||category==='Scavenged')row.id=key;
          rows.push(row);
        }
        trackedSummary.push({label:category==='Scavenged'?'Scavenged '+label:label,amount:row.amount,icon:row.icon,id:row.id});
      }
    }
    renderLootList(panel,rows,empty,group,tracked);
  });
  if(livePanel){
    const compact=trackedSummary.length?[...trackedSummary]:defaultSummary;
    if(showClub&&scavenged.length)compact.push({label:"Goblin's Club",amount:quantity(scavenged)});
    renderLootReadings($('lootSummary'),trackedSummary);
    renderLootReadings($('simpleLoot'),compact);
  }
}
function addWholeHuntDamage(total,row){
  const amount=row.standardDamage??(row.sentryRoom===true&&!row.sentryDamageUnavailable?row.damage:null);
  if(!Number.isFinite(amount))return row.duration>0?NaN:total;
  return total+amount;
}
function newHuntSummary(id){
  return {id,targetReadings:new Map(),members:new Map(),models:new Map(),segments:new Map(),rooms:new Set(),roomKeys:new Set(),actors:new Map(),supportByActor:new Map(),caves:new Set(),complete:false,damage:0,ended:0,
    wholeByActor:new Map(),standardDamage:0,standardComplete:true,sentryOnly:false,sentry:{damage:0,actors:new Map(),supportByActor:new Map(),weapons:new Map()}};
}
function addHuntRow(h,r){
  addTargetReading(h.targetReadings,r);
  h.clubEquipped||=holdsGoblinClub(r);
  h.xpCapped||=cappedHuntXp(r);
  h.excluded||=isPalaceRun(r);
  h.sentryOnly||=r.archiveSentryOnly===true;
  h.standardDamage=addWholeHuntDamage(h.standardDamage,r);
  h.standardComplete=Number.isFinite(h.standardDamage);
  h.wholeByActor.set(r.actor,addWholeHuntDamage(h.wholeByActor.get(r.actor)??0,r));
  h.ended=Math.max(h.ended,r.date||0);
  const key=r.segment||(r.source==='Capture'?r.id.slice(0,-(r.actor.length+1)):r.hunt);
  let segment=h.segments.get(key);
  if(!segment){
    segment={listed:new Set(),measured:new Set()};
    h.segments.set(key,segment);
  }
  if(r.source==='Capture')noteXpCap(segment,r);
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
  if(sentryMs>0&&!r.sentryDamageUnavailable){
    segment.confirmedSentryMs=Math.max(segment.confirmedSentryMs||0,sentryMs);
    const totals=h.sentry.effectiveActors??=new Map();
    const amount=effectiveValue(r)??NaN;
    totals.set(r.actor,(totals.get(r.actor)??0)+amount);
    h.sentry.effectiveDamage=(h.sentry.effectiveDamage??0)+amount;
    if(r.effectiveUnavailable)h.sentry.incomplete=true;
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
    room:r.room,cave:r.cave,duration:r.duration,sentryMs,kills:r.kills,ambers:r.ambers,amberTypes:r.amberTypes,lootDrops:r.lootDrops,rawGold:r.rawGold,gatheredGold:r.gatheredGold,xp:r.xp,charmXp:r.charmXp,mana:r.mana,poetManaRange:r.poetManaRange,maxVita:r.maxVita,partyMode:r.partyMode,started:r.started,date:r.date,offsetMs:r.offsetMs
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
  if(Number.isFinite(r.damage)||r.effectiveUnavailable)segment.measured.add(r.actor);
  if(!h.members.has(r.actor))h.members.set(r.actor,new Set());
  h.members.get(r.actor).add(readableItem(r.weapon));
}
function summarizeHunt({id,clubEquipped,targetReadings,members,models,segments,rooms,roomKeys,actors,supportByActor,caves,complete,endXpBar,xpCapped,damage,excluded,ended,sentry,sentryOnly,wholeByActor,standardDamage,standardComplete}){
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
  const xpSample=huntRankingXp(segments.values()),{xp,rankXp}=xpSample;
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
  const totalDamage=standardComplete?standardDamage:null;
  return {clubEquipped,manaRange:recordedPoetMana(segments.values()),...huntLootTotals(segments.values()),targeting:huntTargetingText(targetReadings),mobDebuffs:debuffs.observedMs?debuffs:null,endXpBar,xpCapped,xpSample,standardDps,totalDamage,wholeByActor,sentry,sentryOnly,damageMs,sentryDamage,sentryDps,sentryDpsPerMana,sentryCap,confirmedSentryMs,sentryMs,sentryPct:sentryPercent(sentryMs,ms),excluded,ended,models,damage,dps:damageMs?damage*1000/damageMs:null,complete,actors,supportByActor,cave:[...caves].join(', '),cap,id,date,roomKeys:[...roomKeys].join(' '),rooms:[...rooms].join(', '),members,incompleteMembers,xp,ms,rankXp,rankRate:killXpPerHour(rankXp,xpSample.ms),rate:killXpPerHour(xp,xpSample.ms),low,high,avg:coverage?area/coverage:null};
}
const cachedHuntSummaries=new Map();
async function visitHuntSummaries(visit,capturedOnly=false,options={}){
  await visitCompactEvidenceHunts((rows,meta)=>{
    let cached=cachedHuntSummaries.get(meta.id);
    if(cached?.revision!==meta.revision){
      cached={revision:meta.revision,views:new Map()};
      cachedHuntSummaries.set(meta.id,cached);
      // Segment maps include loadouts, loot and debuff histories.
      if(cachedHuntSummaries.size>32)cachedHuntSummaries.delete(cachedHuntSummaries.keys().next().value);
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
    if(summary)visit(...summary,meta,rows);
  },{includeExcluded:true,...options});
}

function rankedHuntRoster(h,sentryOnly=h.sentryOnly){
  return [...h.members].map(([name,items])=>{
    const damage=h.actors.get(name);
    const measured=sentryOnly&&h.sentry?.actors.has(name)&&h.confirmedSentryMs>0&&Number.isFinite(damage);
    const dps=sentryOnly?(measured?h.sentry.actors.get(name)*1000/h.confirmedSentryMs:null):
      Number.isFinite(damage)&&h.damageMs>0&&!h.incompleteMembers.has(name)?damage*1000/h.damageMs:null;
    const model=h.models.get(name);
    const effectiveDamage=h.sentry?.effectiveActors?.get(name);
    return {name,items:[...items],dps,...(sentryOnly&&{damage:h.sentry.actors.get(name),effectiveDamage,
      effectiveDps:Number.isFinite(effectiveDamage)&&h.confirmedSentryMs>0?effectiveDamage*1000/h.confirmedSentryMs:null}),role:model?.role,portrait:model?.portrait,bagItems:model?.bagItems};
  }).sort((a,b)=>(b.dps??-1)-(a.dps??-1)||a.name.localeCompare(b.name));
}
