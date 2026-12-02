const $=id=>document.getElementById(id), sides=['A','B'];
const profiles=new Map(), inventory={A:[],B:[]};
const format=n=>Number.isFinite(n)?n.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
let comparisonRoster=null;
let displayMax=48,version=0,refreshVersion=0;
let profilesLoaded=false,comparisonDirty=true,buildPreselection=null;
function note(text){$('notice').textContent=text}
function fail(e){note('Archive could not complete the request · '+e.message)}
function options(el,items,first){
  const old=el.value;el.replaceChildren(...(first?[new Option(first,'')]:[]),...items.map(([key,label])=>new Option(label,key)));
  if([...el.options].some(o=>o.value===old))el.value=old;
}
function list(items){return [...new Set(items)].sort((a,b)=>a.localeCompare(b))}
function directory(){
  const query=$('search').value.toLowerCase(),names=list([...profiles.keys()]).filter(n=>n.toLowerCase().includes(query));
  const root=$('directory');root.replaceChildren();for(const name of names.slice(0,displayMax)){
    const p=profiles.get(name),b=document.createElement('button');b.textContent=name;b.title='Select '+name+' as character A';
    b.prepend(memberAvatar({name,bagItems:recordedBagItems(p),bagSource:'Last observed bag'},p));
    if(p.role){const small=document.createElement('small');small.textContent=p.role;b.append(small)}
    b.onclick=()=>openRecordedBuildComparison([{actor:name}]).catch(fail);root.append(b)
  }
  $('more').hidden=names.length<=displayMax;if(!names.length)root.textContent=query?'No matching character.':'Capture a hunt or add your first character below.';
}
function sizeOf(r){return r.size|| (r.lineup?r.lineup.split(' / ').length+1:0)}
// Older profiles predate bag readings. Look back through captures until Sonia has one.
let legacyProfileBag;
async function legacySoniaProfileBag(){
  const result={};
  await transact('runs','readonly',store=>{
    const range=IDBKeyRange.bound(['Capture',0],['Capture',Number.MAX_SAFE_INTEGER]);
    const request=store.index('captureDate').openCursor(range,'prev');
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const row=cursor.value,items=recordedBagItems(row);
      if(items){result.bagReading=JSON.stringify(items);return}
      cursor.continue();
    };
  });
  return result;
}
async function refresh(){
  const token=++refreshVersion;const next=new Map(defaultCharacters.map(name=>[name,{name}]));await scanArchive('profiles',null,p=>next.set(p.name,p));if(token!==refreshVersion)return;
  const sonia=[...next.values()].find(p=>p.name.toLowerCase()==='sonia');
  if(sonia&&!sonia.bagReading){
    legacyProfileBag??=legacySoniaProfileBag().catch(error=>{legacyProfileBag=null;throw error});
    Object.assign(sonia,await legacyProfileBag);
    if(token!==refreshVersion)return;
  }
  profiles.clear();for(const [name,p] of next)profiles.set(name,p);
  comparisonRoster=null;
  directory();$('directoryCount').textContent=profiles.size+' characters on this device';
  profilesLoaded=true;comparisonDirty=true;
  await syncArchiveComparison();
}
function archiveComparisonVisible(){
  return !$('simulator').hidden&&$('simulator').open&&$('simBuildComparison').open&&
    !$('simBuildComparison').hidden&&!window.frameElement?.hidden&&!document.hidden;
}
async function syncArchiveComparison(){
  if(!archiveComparisonVisible()){
    version++;comparisonDirty=true;comparisonRoster=null;
    return;
  }
  if(!profilesLoaded||!comparisonDirty)return;
  comparisonDirty=false;
  try{await loadSelections()}catch(error){comparisonDirty=true;throw error}
}
async function openRecordedBuildComparison(rows,size){
  buildPreselection={rows,size};
  comparisonDirty=true;
  location.hash='simulator/builds';
  openArchivePage();
  await syncArchiveComparison();
  $('actorATiles').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
}
function pickBuildOption(select,value,normalize=String){
  if(!value)return;
  const wanted=normalize(value);
  const option=[...select.options].find(choice=>normalize(choice.value)===wanted);
  if(option)select.value=option.value;
}
function buildSkillKey(value){return value.split(' / ').sort().join(' / ')}

async function readComparisonRoster(){
  const actors=new Map(),models=new Map();
  await visitCompactEvidenceHunts(rows=>{
    for(const row of rows){
      if(!(archiveDamageMs(row)>0)||!evidenceActor(row))continue;
      if(!actors.has(row.actor))actors.set(row.actor,{loadouts:new Map(),rooms:new Map(),last:0});
      const entry=actors.get(row.actor);
      entry.loadouts.set(JSON.stringify([row.weapon,row.kit]),[row.weapon,row.kit||'']);
      entry.last=Math.max(entry.last,row.date||0);addRoomChoice(entry.rooms,row);
      rememberMemberModel(models,row,row.date||0);
    }
  });
  return {actors,models};
}

async function loadSelections(){
  const token=++version,choices=new Map(),selection=buildPreselection;
  $('verdict').textContent='Reading recorded builds…';
  comparisonRoster??=readComparisonRoster().catch(error=>{comparisonRoster=null;throw error});
  const {actors,models}=await comparisonRoster;
  if(token!==version)return;
  const names=[...actors.keys()].sort((a,b)=>actors.get(b).last-actors.get(a).last||a.localeCompare(b));
  const extra=sides.map(k=>$('actor'+k).value).concat((selection?.rows||[]).map(row=>row.actor));
  for(const name of extra)if(name&&!names.includes(name))names.push(name);
  if(selection?.size){
    $('comparePartySize').value=String(selection.size);
    $('sameParty').checked=true;$('sameMana').checked=true;$('room').value='';
  }
  for(const [index,k] of sides.entries()){
    const picker=$('actor'+k),old=picker.value,prior=localStorage.getItem('meter-compare-actor');
    options(picker,names.map(name=>[name,name]));
    if(!old){
      const other=k==='B'?$('actorA').value:null;
      const recruit=names.find(name=>name!==other&&name!=='Sonia'&&models.get(name)?.role!=='Player');
      picker.value=k==='A'&&names.includes(prior)?prior:(recruit||names.find(name=>name!==other)||names[0]||'');
    }
    pickBuildOption(picker,selection?.rows[index]?.actor);
    const entry=actors.get(picker.value);
    for(const [room,labels] of entry?.rooms||[])choices.set(room,new Set([...(choices.get(room)||[]),...labels]));
    inventory[k]=entry?[...entry.loadouts.values()]:[];
    drawEvidencePicker('actor'+k,'actor',models);
    const weapon=$('weapon'+k),kit=$('kit'+k),preset=selection?.rows[index];
    evidenceWeapons(weapon,inventory[k].map(x=>x[0]));
    if(preset){weapon.value='';kit.value='';pickBuildOption(weapon,preset.weapon)}
    kits(k);
    if(preset)pickBuildOption(kit,preset.skills?.kit,buildSkillKey);
    drawEvidencePicker('weapon'+k,'weapon');
  }
  if($('actorA').value)localStorage.setItem('meter-compare-actor',$('actorA').value);
  if(buildPreselection===selection)buildPreselection=null;
  options($('room'),roomChoices(choices),'All shared rooms');
  await compare();
}
function kits(k){
  const w=$('weapon'+k).value;
  options($('kit'+k),list(inventory[k].filter(x=>!w||w===x[0]).map(x=>x[1]).filter(Boolean)).map(x=>[x,x]),'All observed kits');
}
function accumulateBuildCondition(map,row,filters,ms){
  const size=sizeOf(row);
  if(!size||!row.room||(filters.size&&filters.size!==size))return;
  if(filters.party&&!row.lineup&&size>1)return;
  const partners=filters.party?(row.lineup||'').split(' / ').filter(n=>n&&!filters.actors.includes(n)).sort():[];
  const cap=filters.mana?stableMana(row):null;
  if(filters.mana&&!(cap>0))return;
  const id=JSON.stringify([row.room,size,partners,cap,row.cave||'',row.lfg??null]);
  let group=map.get(id);
  if(!group){
    group={ms:0,damage:0,support:0,skills:new Map(),hunts:new Map(),segments:new Map()};
    map.set(id,group);
  }
  if(row.source==='Capture'&&row.hunt){
    const hunt=group.hunts.get(row.hunt)||{hunt:row.hunt,start:row.started||0,damage:0,ms:0};
    hunt.damage+=row.damage;hunt.ms+=ms;group.hunts.set(row.hunt,hunt);
    if(row.segment&&row.sentryRoom===true){
      group.segments.set(JSON.stringify([row.hunt,row.segment]),{hunt:row.hunt,ms,damage:row.damage});
    }
  }
  group.support=addSupportDamage(group.support,archivedSupportDamage(row));
  group.ms+=ms;group.damage+=row.damage;
  for(const [key,skill] of Object.entries(row.stats?.skills||{}))if(Number.isFinite(skill.damage)){
    group.skills.set(key,(group.skills.get(key)||0)+skill.damage);
  }
}

function buildConditionResults(maps,closedHunts){
  const matches=[];
  for(const [condition,first] of maps[0]){
    const second=maps[1].get(condition);
    if(!second)continue;
    const groups=[first,second];
    const samples=groups.map(group=>[...group.hunts.values()].filter(hunt=>hunt.ms>=60000&&closedHunts.has(hunt.hunt))
      .map(hunt=>({...hunt,dps:1000*hunt.damage/hunt.ms})));
    const wins=pairedHunts(samples[1],samples[0]);
    matches.push({condition,groups,samples,wins});
  }
  return matches.sort((a,b)=>b.wins.pairs-a.wins.pairs||a.condition.localeCompare(b.condition));
}

function buildComparisonVerdict(matches){
  if(!matches.length)return 'No shared conditions for these selections. Check the room, size, supporting recruits, and mana filters.';
  const best=matches[0],pair=best.wins;
  if(pair.pairs<3)return 'Too few matched hunts for a verdict. '+pair.pairs+' of 3 independent pairs in the most sampled shared condition; each side needs at least one minute per hunt.';
  const [room,size,,,cave]=JSON.parse(best.condition);
  return 'B vs. A · '+(pair.gain>=0?'+':'')+pair.gain.toFixed(1)+'% median Sentry DPS · '+pair.wins+' of '+pair.pairs+
    ' wins · '+roomLabel(room,cave)+' · '+size+' players';
}

function sharedRecruitHunts(matches,closed){
  const hunts=new Map();
  for(const {groups:[a,b]} of matches){
    for(const [key,first] of a.segments){
      const second=b.segments.get(key);
      if(!second||first.ms!==second.ms||!closed.has(first.hunt))continue;
      const hunt=hunts.get(first.hunt)||{ms:0,first:0,second:0};
      hunt.ms+=first.ms;hunt.first+=first.damage;hunt.second+=second.damage;
      hunts.set(first.hunt,hunt);
    }
  }
  const deltas=[];
  for(const hunt of hunts.values())if(hunt.ms>=60000)deltas.push(1000*(hunt.second-hunt.first)/hunt.ms);
  return {count:deltas.length,aWins:deltas.filter(n=>n<0).length,bWins:deltas.filter(n=>n>0).length,
    ties:deltas.filter(n=>n===0).length,delta:median(deltas)};
}

function showSharedRecruitHunts(matches,closed,actors){
  const root=$('sharedHuntResults');root.replaceChildren();
  root.hidden=!actors[0]||!actors[1]||actors[0]===actors[1];
  if(root.hidden)return;
  const result=sharedRecruitHunts(matches,closed);
  const heading=document.createElement('h3');heading.textContent='Same-hunt head-to-head';
  const detail=document.createElement('p');
  detail.textContent=result.count?
    actors[0]+' won '+result.aWins+' · '+actors[1]+' won '+result.bWins+' · Ties '+result.ties+
      '. Median DPS difference (B − A) '+signedHuntNumber(result.delta)+' across '+result.count+' completed '+(result.count===1?'hunt.':'hunts.'):
    'No completed hunts with a shared minute in the selected Sentry segments.';
  root.append(heading,detail);
}

function renderBuildSamples(root,samples){
  const stats=$('sampleStats');root.replaceChildren();stats.replaceChildren();
  if(!samples.length){root.textContent='No recorded samples for these selections.';return}
  metricTable(root,['Side','Date','Weapon','Room','Seconds','Sentry DPS'],samples.map(({side,row,ms})=>[
    side,row.date?new Date(row.date).toLocaleString():'Legacy snapshot',readableItem(row.weapon),roomLabel(row.room,row.cave,row.roomName),
    format(ms/1000),format(1000*row.damage/ms)]),{key:'build-samples',descending:[1,4,5],skip:[1]});
  for(const [index,tr] of [...root.querySelectorAll('tbody tr')].entries()){
    const {row,ms}=samples[index],sample=document.createElement('button');
    sample.type='button';sample.textContent=tr.cells[1].textContent;
    sample.onclick=()=>{
      stats.replaceChildren();
      renderAnalysis(stats,row.stats,row.actor,ms);
      if(row.hunt){
        const source=document.createElement('button');
        source.type='button';source.textContent='Open source hunt';
        source.onclick=()=>openRecordedHunt(row.hunt,{actor:row.actor}).catch(fail);
        stats.prepend(source);
      }
      const keys=Object.entries(row.stats?.skills||{}).filter(([,v])=>v.damage).sort((a,b)=>b[1].damage-a[1].damage);
      if(keys.length)metricTable(stats,['Skill','Damage','Character share'],keys.map(([name,value])=>
        [name,format(value.damage),row.damage?format(100*value.damage/row.damage)+'%':'—']));
    };
    tr.cells[1].replaceChildren(sample);
  }
}

async function compare(){
  const token=++version,filters={actors:sides.map(k=>$('actor'+k).value),room:$('room').value,
    size:Number($('comparePartySize').value),party:$('sameParty').checked,mana:$('sameMana').checked};
  const results=await Promise.all(sides.map(async (side,index)=>{
    const actor=filters.actors[index],weapon=$('weapon'+side).value,kit=$('kit'+side).value;
    const groups=new Map(),samples=[];
    if(actor)await visitEvidenceIndex('actor',IDBKeyRange.only(actor),row=>{
      const ms=archiveDamageMs(row);
      if(!(ms>0)||!Number.isFinite(row.damage)||(weapon&&weapon!==row.weapon)||(kit&&kit!==row.kit)||
        (filters.room&&filters.room!==row.room)||(filters.size&&filters.size!==sizeOf(row)))return;
      samples.push({side,row,ms});samples.sort((a,b)=>(b.row.date||0)-(a.row.date||0));if(samples.length>10)samples.pop();
      accumulateBuildCondition(groups,row,filters,ms);
    });
    return {groups,samples};
  }));
  if(token!==version)return;
  const maps=results.map(result=>result.groups),ids=new Set();
  for(const [condition,first] of maps[0]){
    const second=maps[1].get(condition);
    if(second)for(const group of [first,second])for(const hunt of group.hunts.keys())ids.add(hunt);
  }
  const closed=await comparisonClosedHunts(ids);
  if(token!==version)return;
  const matches=buildConditionResults(maps,closed),root=$('comparison'),detail=$('skillsCompare');
  root.replaceChildren();detail.replaceChildren();
  showSharedRecruitHunts(matches,closed,filters.actors);
  const overlap=['weapon','kit'].every(id=>!$(id+'A').value||!$(id+'B').value||$(id+'A').value===$(id+'B').value);
  const sameBuild=filters.actors[0]===filters.actors[1]&&overlap;
  $('verdict').textContent=!filters.actors[0]?'No recorded recruits with measured DPS yet.':
    sameBuild?'Choose a different recruit, or pick distinct weapons or skill kits for this character.':buildComparisonVerdict(matches);
  renderBuildSamples($('samples'),results.flatMap(result=>result.samples));
  if(!matches.length||sameBuild)return;
  const totals=maps.map(()=>({dps:0,support:0,ms:0,damage:0,hunts:new Set(),skills:new Map()}));
  let totalWeight=0;
  for(const {groups} of matches){
    const weight=Math.min(...groups.map(group=>group.ms));totalWeight+=weight;
    groups.forEach((group,index)=>{
      const total=totals[index];total.ms+=group.ms;total.damage+=group.damage;total.dps+=weight*group.damage*1000/group.ms;
      total.support=addSupportDamage(total.support,group.support===null?null:weight*group.support*1000/group.ms);
      for(const hunt of group.hunts.keys())total.hunts.add(hunt);
      for(const [skill,damage] of group.skills)total.skills.set(skill,(total.skills.get(skill)||0)+weight*damage*1000/group.ms);
    });
  }
  for(const total of totals){
    total.dps/=totalWeight;
    if(total.support!==null)total.support/=totalWeight;
  }
  const fields=[['Total Sentry DPS',t=>t.dps],['Personal DPS',t=>t.support===null?null:t.dps-t.support],['Support DPS',t=>t.support],
    ['Recorded hunts',t=>t.hunts.size],['Sampled time (min)',t=>t.ms/60000],['Credited damage',t=>t.damage]];
  const values=fields.map(([label,value],index)=>{
    const [a,b]=totals.map(value),comparable=index<3&&Number.isFinite(a)&&Number.isFinite(b);
    const pct=comparable&&a>0?100*(b-a)/a:null;
    const delta=comparable?(b>a?'+':'')+format(b-a)+(pct===null?'':' ('+(pct>0?'+':'')+format(pct)+'%)'):'—';
    return [label,...[a,b].map(n=>Number.isFinite(n)?format(n):'Unknown'),delta];
  });
  metricTable(root,['Shared conditions · '+matches.length,...filters.actors.map((actor,index)=>sides[index]+' · '+actor),'B − A'],values,{skip:[0,1,2,3]});
  const rows=matches.map(({condition,samples,wins})=>{
    const [room,size,partners,cap,cave,lfg]=JSON.parse(condition);
    return [roomLabel(room,cave),size,partners.join(', ')||'—',cap==null?'—':format(cap),lfg??'—',
      samples.map(side=>side.length).join(' / '),swapSummary(wins)];
  });
  metricTable(root,['Room','Size','Supporting recruits','Max mana','LFG rank','Timed hunts A / B','Independent pairs'],rows,{skip:[6]});
  const skills=list(totals.flatMap(total=>[...total.skills.keys()]));
  if(skills.length)metricTable(detail,['Skill','A Sentry DPS','B Sentry DPS'],skills.map(name=>
    [name,...totals.map(total=>format((total.skills.get(name)||0)/totalWeight))]));
}

async function comparisonClosedHunts(ids){
  const closed=new Set();
  if(ids.size)await visitCompactEvidenceHunts((rows,meta)=>{
    if(ids.has(meta.id)&&rows.some(row=>row.huntComplete===true))closed.add(meta.id);
  },{ids});
  return closed;
}

for(const k of sides){
  $('actor'+k).onchange=()=>{$('weapon'+k).value='';$('kit'+k).value='';loadSelections().catch(fail)};
  $('weapon'+k).onchange=()=>{$('kit'+k).value='';loadSelections().catch(fail)};
  $('kit'+k).onchange=()=>loadSelections().catch(fail);
}
for(const id of ['room','comparePartySize','sameParty','sameMana'])$(id).onchange=()=>loadSelections().catch(fail);
$('simulator').addEventListener('toggle',()=>syncArchiveComparison().catch(fail));
$('simBuildComparison').addEventListener('toggle',()=>syncArchiveComparison().catch(fail));
document.addEventListener('visibilitychange',()=>syncArchiveComparison().catch(fail));
if(window.frameElement)new MutationObserver(()=>syncArchiveComparison().catch(fail)).observe(window.frameElement,{attributeFilter:['hidden']});
$('search').oninput=()=>{displayMax=48;directory()};$('more').onclick=()=>{displayMax+=48;directory()};
$('refresh').onclick=()=>{refresh().catch(fail);refreshVisibleHuntArchive();if($('records').open)refreshBests();if($('tiers').open)updateTiers()};
$('weapons').replaceChildren(...Object.keys(weaponData).sort().map(x=>new Option(readableItem(x),x)));
$('entry').onsubmit=async e=>{
  e.preventDefault();const actor=$('name').value.trim(),weapon=$('item').value.trim();
  if(!actor)return;
  try{
    await recordProfiles([{name:actor,weapon}]);
    $('entry').reset();await refresh();await openRecordedBuildComparison([{actor}]);note('Character saved.');
  }catch(err){fail(err)}
};
refresh().catch(fail);
