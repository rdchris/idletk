const $=id=>document.getElementById(id), sides=['A','B'];
const profiles=new Map(), inventory={A:[],B:[]};
const format=n=>Number(n).toLocaleString(undefined,{maximumFractionDigits:1});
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
    b.prepend(memberAvatar({name},p,48));
    if(p.role){const small=document.createElement('small');small.textContent=p.role;b.append(small)}
    b.onclick=()=>openRecordedBuildComparison([{actor:name}]).catch(fail);root.append(b)
  }
  $('more').hidden=names.length<=displayMax;if(!names.length)root.textContent=query?'No matching character.':'Capture a hunt or add your first character below.';
}
function sizeOf(r){return r.size|| (r.lineup?r.lineup.split(' / ').length+1:0)}
async function refresh(){
  const token=++refreshVersion;const next=new Map(defaultCharacters.map(name=>[name,{name}]));await scanArchive('profiles',null,p=>next.set(p.name,p));if(token!==refreshVersion)return;
  profiles.clear();for(const [name,p] of next)profiles.set(name,p);
  const first=!$('actorA').value;const names=list([...profiles.keys()]);for(const k of sides)options($('actor'+k),names.map(n=>[n,n]));
  if(first){
    const prior=localStorage.getItem('meter-compare-actor'),initial=profiles.has(prior)?prior:names.find(n=>profiles.get(n).weapon)||names[0];
    if(initial)for(const k of sides)$('actor'+k).value=initial;
  }
  directory();note(names.length+' characters on this device');
  profilesLoaded=true;comparisonDirty=true;
  await syncArchiveComparison();
}
function archiveComparisonVisible(){
  return !$('simulator').hidden&&$('simulator').open&&$('simBuildComparison').open&&
    !$('simBuildComparison').hidden&&!window.frameElement?.hidden&&!document.hidden;
}
async function syncArchiveComparison(){
  if(!archiveComparisonVisible()){
    version++;comparisonDirty=true;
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
  $('actorA').focus({preventScroll:true});
  await syncArchiveComparison();
}
function pickBuildOption(select,value,normalize=String){
  if(!value)return;
  const wanted=normalize(value);
  const option=[...select.options].find(choice=>normalize(choice.value)===wanted);
  if(option)select.value=option.value;
}
function buildSkillKey(value){return value.split(' / ').sort().join(' / ')}

async function loadSelections(){
  const token=++version,choices=new Map(),selection=buildPreselection;
  if(selection){
    for(const [index,row] of selection.rows.entries()){
      const picker=$('actor'+sides[index]);
      if(row.actor&&![...picker.options].some(option=>option.value===row.actor))picker.add(new Option(row.actor,row.actor));
      pickBuildOption(picker,row.actor);
    }
    if(selection.size){
      $('comparePartySize').value=String(selection.size);
      $('sameParty').checked=true;$('sameMana').checked=true;
      $('room').value='';
    }
  }
  if($('actorA').value)localStorage.setItem('meter-compare-actor',$('actorA').value);
  $('verdict').textContent='Reading recorded builds…';
  await Promise.all(sides.map(async (k,index)=>{
    const name=$('actor'+k).value,keys=new Map();
    if(name)await visitEvidenceIndex('actor',IDBKeyRange.only(name),r=>{
      if(!(archiveDamageMs(r)>0))return;
      addRoomChoice(choices,r);
      const id=JSON.stringify([r.weapon,r.kit||'',r.room||'']);keys.set(id,[r.weapon,r.kit||'',r.room||'']);
    });
    if(token!==version)return;
    inventory[k]=[...keys.values()];
    const p=profiles.get(name)||{},img=$('img'+k);
    showPortrait(img,p.portrait||(['mage','rogue','warrior','poet'].includes(p.role?.toLowerCase())?p.role.toLowerCase():'ally')+'.png');
    const weapon=$('weapon'+k),kit=$('kit'+k),preset=selection?.rows[index];
    options(weapon,list(inventory[k].map(x=>x[0]).filter(Boolean)).map(x=>[x,readableItem(x)]),'All observed weapons');
    if(preset){weapon.value='';kit.value='';pickBuildOption(weapon,preset.weapon)}
    kits(k);
    if(preset)pickBuildOption(kit,preset.skills?.kit,buildSkillKey);
  }));
  if(token!==version)return;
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
    group={ms:0,damage:0,skills:new Map(),hunts:new Map()};
    map.set(id,group);
  }
  if(row.source==='Capture'&&row.hunt){
    const hunt=group.hunts.get(row.hunt)||{hunt:row.hunt,start:row.started||0,damage:0,ms:0};
    hunt.damage+=row.damage;hunt.ms+=ms;group.hunts.set(row.hunt,hunt);
  }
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
    if(second)for(const group of [first,second])for(const hunt of group.hunts.values())if(hunt.ms>=60000)ids.add(hunt.hunt);
  }
  const closed=await comparisonClosedHunts(ids);
  if(token!==version)return;
  const matches=buildConditionResults(maps,closed),root=$('comparison'),detail=$('skillsCompare');
  root.replaceChildren();detail.replaceChildren();
  $('verdict').textContent=buildComparisonVerdict(matches);
  renderBuildSamples($('samples'),results.flatMap(result=>result.samples));
  if(!matches.length)return;
  const totals=maps.map(()=>({dps:0,ms:0,damage:0,hunts:new Set(),skills:new Map()}));
  let totalWeight=0;
  for(const {groups} of matches){
    const weight=Math.min(...groups.map(group=>group.ms));totalWeight+=weight;
    groups.forEach((group,index)=>{
      const total=totals[index];total.ms+=group.ms;total.damage+=group.damage;total.dps+=weight*group.damage*1000/group.ms;
      for(const hunt of group.hunts.keys())total.hunts.add(hunt);
      for(const [skill,damage] of group.skills)total.skills.set(skill,(total.skills.get(skill)||0)+weight*damage*1000/group.ms);
    });
  }
  for(const total of totals)total.dps/=totalWeight;
  const fields=[['Descriptive Sentry DPS',total=>format(total.dps)],['Recorded hunts',total=>total.hunts.size],
    ['Sampled time (min)',total=>format(total.ms/60000)],['Credited damage',total=>format(total.damage)]];
  metricTable(root,['Shared conditions · '+matches.length,...filters.actors.map((actor,index)=>sides[index]+' · '+actor)],fields.map(([label,value])=>[label,...totals.map(value)]),
    {skip:[0,1,2]});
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
  $('actor'+k).onchange=()=>loadSelections().catch(fail);
  $('weapon'+k).onchange=()=>{kits(k);compare().catch(fail)};
  $('kit'+k).onchange=()=>compare().catch(fail);
}
for(const id of ['room','comparePartySize','sameParty','sameMana'])$(id).onchange=()=>compare().catch(fail);
$('simulator').addEventListener('toggle',()=>syncArchiveComparison().catch(fail));
$('simBuildComparison').addEventListener('toggle',()=>syncArchiveComparison().catch(fail));
document.addEventListener('visibilitychange',()=>syncArchiveComparison().catch(fail));
if(window.frameElement)new MutationObserver(()=>syncArchiveComparison().catch(fail)).observe(window.frameElement,{attributeFilter:['hidden']});
$('search').oninput=()=>{displayMax=48;directory()};$('more').onclick=()=>{displayMax+=48;directory()};
$('refresh').onclick=()=>{refresh().catch(fail);if(!$('history').hidden)refreshHuntArchive().catch(fail);if($('records').open)refreshBests();if($('tiers').open)updateTiers()};
$('weapons').replaceChildren(...Object.keys(weaponData).sort().map(x=>new Option(readableItem(x),x)));
$('entry').onsubmit=async e=>{
  e.preventDefault();const actor=$('name').value.trim(),weapon=$('item').value.trim();
  if(!actor)return;
  try{
    await recordProfiles([{name:actor,weapon}]);
    $('entry').reset();await refresh();$('actorA').value=actor;comparisonDirty=true;await syncArchiveComparison();note('Character saved.');
  }catch(err){fail(err)}
};
refresh().catch(fail);
