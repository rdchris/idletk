const $=id=>document.getElementById(id), sides=['A','B'];
const profiles=new Map(), inventory={A:[],B:[]};
const format=n=>Number(n).toLocaleString(undefined,{maximumFractionDigits:1});
let displayMax=48,version=0,refreshVersion=0;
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
    if(p.role){const small=document.createElement('small');small.textContent=p.role;b.append(small)}
    b.onclick=()=>{location.hash='simulator/builds';$('actorA').value=name;loadSelections().catch(fail)};root.append(b)
  }
  $('more').hidden=names.length<=displayMax;if(!names.length)root.textContent=query?'No matching character.':'Capture a hunt or add your first character below.';
}
function sizeOf(r){return r.size|| (r.lineup?r.lineup.split(' / ').length+1:0)}
async function refresh(){
  const token=++refreshVersion;await migrateSnapshots();const next=new Map(defaultCharacters.map(name=>[name,{name}]));await scanArchive('profiles',null,p=>next.set(p.name,p));if(token!==refreshVersion)return;
  profiles.clear();for(const [name,p] of next)profiles.set(name,p);
  const first=!$('actorA').value;const names=list([...profiles.keys()]);for(const k of sides)options($('actor'+k),names.map(n=>[n,n]));
  if(first){
    const prior=localStorage.getItem('meter-compare-actor'),initial=profiles.has(prior)?prior:names.find(n=>profiles.get(n).weapon)||names[0];
    if(initial)for(const k of sides)$('actor'+k).value=initial;
  }
  directory();note(names.length+' characters on this device');await loadSelections();
}
let manualRooms=new Map(),comparisonRooms=new Map();
async function loadSelections(){
  const token=++version,choices=new Map();
  if($('actorA').value)localStorage.setItem('meter-compare-actor',$('actorA').value);
  await Promise.all(sides.map(async k=>{
    const name=$('actor'+k).value,keys=new Map();
    if(name)await visitEvidenceIndex('actor',IDBKeyRange.only(name),r=>{addRoomChoice(choices,r);const id=JSON.stringify([r.weapon,r.kit||'',r.room||'']);keys.set(id,[r.weapon,r.kit||'',r.room||''])});
    if(token!==version)return;inventory[k]=[...keys.values()];
    const p=profiles.get(name)||{};const img=$('img'+k);showPortrait(img,p.portrait||(['mage','rogue','warrior','poet'].includes(p.role?.toLowerCase())?p.role.toLowerCase():'ally')+'.png');
    options($('weapon'+k),list(inventory[k].map(x=>x[0])).map(x=>[x,readableItem(x)]),'All observed weapons');kits(k);
  }));
  if(token!==version)return;
  comparisonRooms=choices;
  const rooms=roomChoices(choices);
  options($('room'),rooms,'All shared rooms');
  manualRooms=new Map();
  for(const [key,label] of rooms){
    let unique=label,index=1;
    while(manualRooms.has(unique))unique=label+' ('+(++index)+')';
    manualRooms.set(unique,key);
  }
  $('rooms').replaceChildren(...[...manualRooms.keys()].map(label=>new Option(label,label)));await compare();
}
function kits(k){
  const w=$('weapon'+k).value;
  options($('kit'+k),list(inventory[k].filter(x=>!w||w===x[0]).map(x=>x[1]).filter(Boolean)).map(x=>[x,x]),'All observed kits');
}
function accumulate(map,r){
  const size=sizeOf(r);if(!size||!r.room||!r.duration)return;
  const party=$('sameParty').checked;
  if(party&&!r.lineup&&size>1)return;
  const focused=[$('actorA').value,$('actorB').value];
  const partners=party?(r.lineup||'').split(' / ').filter(n=>n&&!focused.includes(n)).sort():[];
  const matchMana=$('sameMana').checked,m=r.mana;
  if(matchMana&&(!m||m.capMin!==m.capMax||m.ms<0.95*r.duration))return;
  const id=JSON.stringify([r.room,size,partners,matchMana?m.capMin:null]);let g=map.get(id);
  if(!g){g={ms:0,manaMs:0,manaArea:0,damage:0,skills:new Map(),huntSamples:new Map(),runs:new Set()};map.set(id,g)}
  if(r.source==='Capture'&&r.hunt){
    const h=g.huntSamples.get(r.hunt)||{hunt:r.hunt,start:r.started||0,damage:0,ms:0};
    h.damage+=r.damage;h.ms+=r.duration;g.huntSamples.set(r.hunt,h);
  }
  if(m?.ms){g.manaMs+=m.ms;g.manaArea+=m.mean*m.ms}g.ms+=r.duration;g.damage+=r.damage;g.runs.add(r.hunt);
  for(const [key,s] of Object.entries(r.stats?.skills||{}))g.skills.set(key,(g.skills.get(key)||0)+s.damage);
}
async function compare(){
  const sampleFields=[r=>r.date||null,r=>readableItem(r.weapon),r=>roomLabel(r.room,r.cave,r.roomName),r=>r.duration,r=>r.duration?r.damage/r.duration:null];
  const samples=[];const token=++version,maps=await Promise.all(sides.map(async k=>{
    const actor=$('actor'+k).value,weapon=$('weapon'+k).value,kit=$('kit'+k).value,room=$('room').value,manual=$('manual').checked,m=new Map();
    if(actor)await visitEvidenceIndex('actor',IDBKeyRange.only(actor),r=>{
      if((!weapon||weapon===r.weapon)&&(!kit||kit===r.kit)&&(!room||room===r.room)&&(manual||r.source!=='Manual')){
        if(k==='A'){samples.push(r);sortedBy('samples',samples,sampleFields,(a,b)=>b.date-a.date);if(samples.length>20)samples.pop()}
        accumulate(m,r)
      }
    });return m;
  }));
  if(token!==version)return;
  const sr=$('samples');sr.replaceChildren();$('sampleStats').replaceChildren();
  if(samples.length){
    metricTable(sr,['Date','Weapon','Room','Seconds','DPS'],samples.map(r=>[r.date?new Date(r.date).toLocaleString():'Legacy snapshot',readableItem(r.weapon),roomLabel(r.room,r.cave,r.roomName),format(r.duration/1000),r.duration?format(1000*r.damage/r.duration):'—']),{key:'samples',descending:[0,3,4],refresh:()=>compare().catch(fail)});
    for(const [i,row] of [...sr.querySelectorAll('tbody tr')].entries()){
      const b=document.createElement('button');b.textContent=row.cells[0].textContent;b.title='Inspect this sample';row.cells[0].replaceChildren(b);b.onclick=()=>{const r=samples[i];const box=$('sampleStats');renderAnalysis(box,r.stats,r.actor,r.duration);
      const keys=Object.entries(r.stats?.skills||{}).filter(([,v])=>v.damage).sort((a,b)=>b[1].damage-a[1].damage);
      if(keys.length)metricTable(box,['Skill','Damage','Character share'],keys.map(([n,v])=>[n,format(v.damage),r.damage?format(100*v.damage/r.damage)+'%':'—']))}
    }
  }else sr.textContent='No recorded samples for this selection.';
  const root=$('comparison'),detail=$('skillsCompare');root.replaceChildren();detail.replaceChildren();
  const shared=[...maps[0].keys()].filter(key=>maps[1].has(key));if(!shared.length){
    $('verdict').textContent='No shared conditions for these selections. Older runs lack mana measurements. Uncheck the mana filter to include them.';return}
  const totals=maps.map(()=>({dps:0,ms:0,manaArea:0,manaMs:0,damage:0,runs:new Set(),skills:new Map()}));let totalWeight=0;
  for(const id of shared){
    const groups=maps.map(m=>m.get(id)),weight=Math.min(...groups.map(g=>g.ms));totalWeight+=weight;
    groups.forEach((g,i)=>{const t=totals[i];t.ms+=g.ms;t.manaMs+=g.manaMs;t.manaArea+=g.manaArea;t.damage+=g.damage;t.dps+=weight*g.damage*1000/g.ms;
      for(const run of g.runs)t.runs.add(run);for(const [skill,d] of g.skills)t.skills.set(skill,(t.skills.get(skill)||0)+weight*d*1000/g.ms)});
  }
  for(const t of totals)t.dps/=totalWeight;
  const [a,b]=totals,delta=b.dps-a.dps;
  $('verdict').textContent='B − A   '+(delta>0?'+':'')+format(delta)+' DPS'+(a.dps?' ('+(delta>0?'+':'')+format(100*delta/a.dps)+'%)':'')+' across '+shared.length+' matched condition'+(shared.length===1?'':'s');
  metricTable(root,['Measurement','A','B'],[['Matched DPS',format(a.dps),format(b.dps)],['Hunts',a.runs.size,b.runs.size],['Time sampled (min)',format(a.ms/60000),format(b.ms/60000)],['Credited damage',format(a.damage),format(b.damage)],['Sonia’s average current mana',...totals.map(t=>t.manaMs?format(t.manaArea/t.manaMs):'Unknown')]]);
  const pairs=[];
  for(const key of shared){
    const samples=maps.map(m=>[...m.get(key).huntSamples.values()].filter(h=>h.ms>=60000).map(h=>({...h,dps:1000*h.damage/h.ms})));
    const pair=pairedHunts(samples[1],samples[0]);
    if(pair.pairs){const [room,size,partners,cap]=JSON.parse(key);pairs.push([roomChoiceLabel(comparisonRooms,room),size,partners.join(', ')||'—',cap==null?'—':format(cap),swapSummary(pair)])}
  }
  if(pairs.length)metricTable(root,['Room','Party size','Matched companions','Max mana','B vs A · independent hunt pairs'],pairs);
  const sk=list([...a.skills.keys(),...b.skills.keys()]).sort((x,y)=>Math.max(a.skills.get(y)||0,b.skills.get(y)||0)-Math.max(a.skills.get(x)||0,b.skills.get(x)||0));
  if(sk.length)metricTable(detail,['Skill','A DPS','A share','B DPS','B share'],sk.map(name=>[name,...totals.flatMap(t=>{const v=(t.skills.get(name)||0)/totalWeight;return [format(v),t.dps?format(100*v/t.dps)+'%':'—']})]));
}
for(const k of sides){$('actor'+k).onchange=()=>loadSelections().catch(fail);$('weapon'+k).onchange=()=>{kits(k);compare().catch(fail)};$('kit'+k).onchange=()=>compare().catch(fail)}
for(const id of ['room','manual','sameParty','sameMana'])$(id).onchange=()=>compare().catch(fail);
$('search').oninput=()=>{displayMax=48;directory()};$('more').onclick=()=>{displayMax+=48;directory()};
$('refresh').onclick=()=>{refresh().catch(fail);if($('history').open)listHunts(true).catch(fail);if($('records').open)refreshBests();if($('tiers').open)updateTiers()};
$('weapons').replaceChildren(...Object.keys(weaponData).sort().map(x=>new Option(readableItem(x),x)));
$('entry').onsubmit=async e=>{
  e.preventDefault();const actor=$('name').value.trim(),weapon=$('item').value.trim(),place=$('place').value.trim(),room=manualRooms.get(place)||place;
  if(!actor)return;const measured=['seconds','damage','size','place'].some(id=>$(id).value!=='');
  if(measured&&(!room||!$('size').value||!$('seconds').value||!$('damage').value)){note('Enter room, party size, seconds and damage together.');return}
  try{
    await recordProfiles([{name:actor,weapon}]);if(measured){
      const id=crypto.randomUUID();await writeRuns([{id,hunt:id,actor,weapon:weapon||'Unknown weapon',kit:'',room,size:Number($('size').value),duration:Number($('seconds').value)*1000,damage:Number($('damage').value),source:'Manual',date:Date.now(),lfg:6}]);
      $('manual').checked=true;
    }
    $('entry').reset();await refresh();$('actorA').value=actor;await loadSelections();note(measured?'Measurement saved.':'Character saved.');
  }catch(err){fail(err)}
};
refresh().catch(fail);
