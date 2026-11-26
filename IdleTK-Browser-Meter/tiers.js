let tierGeneration=0,tierLimit=40,tierData=null,tierLoading=false,tierAgain=false;
const manualPrefix='idletk-manual-tier:';
const poolPrefix='idletk-held-pools:';
function storedPools(id){
  try{const p=JSON.parse(localStorage.getItem(poolPrefix+id));return p?.mana>0&&p?.vita>0?p:undefined}catch{return undefined}
}
function manualGrade(e){return localStorage.getItem(manualPrefix+tierKey(e.role||e.kind,e.id))||undefined}
function editManualGrade(details,e){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent='My grade ';
  for(const grade of ['','S','A','B','C','D'])select.add(new Option(grade||'Unrated',grade));
  select.value=e.tier||'';
  select.onchange=()=>{
    const key=manualPrefix+tierKey(e.role||e.kind,e.id);
    if(select.value)localStorage.setItem(key,select.value);else localStorage.removeItem(key);
    printTierList();
  };
  label.append(select);details.append(label);
}
function editHeldPools(details,e){
  const form=document.createElement('form'),saved=storedPools(e.id),inputs={};
  form.className='archiveFilters';
  for(const field of ['mana','vita']){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent='Equipped max '+field+' ';input.type='number';input.min='1';input.required=true;
    input.value=saved?.[field]??'';input.placeholder=String(e.prior.projection[field]);
    label.append(input);form.append(label);inputs[field]=input;
  }
  const save=document.createElement('button');save.textContent='Use equipped totals';form.append(save);
  form.onsubmit=event=>{event.preventDefault();localStorage.setItem(poolPrefix+e.id,JSON.stringify({mana:inputs.mana.valueAsNumber,vita:inputs.vita.valueAsNumber}));updateTiers()};
  if(saved){const reset=document.createElement('button');reset.type='button';reset.textContent='Use catalog estimate';reset.onclick=()=>{localStorage.removeItem(poolPrefix+e.id);updateTiers()};form.append(reset)}
  details.append(form);
}
function heldOptions(){
  return {group:$('heldGroup').value,otherDps:$('heldOtherDps').valueAsNumber*1e6,targets:$('heldTargets').valueAsNumber,fangHits:$('heldFangHits').valueAsNumber,
    manaShare:$('heldManaShare').valueAsNumber,vitaShare:$('heldVitaShare').valueAsNumber};
}
function printTierList(){
  if(!tierData)return;
  const query=$('tierSearch').value.trim().toLowerCase(),kind=$('tierKind').value;
  const manual=$('tierSource').value==='manual';
  const data=[...tierData.catalog.values()].filter(e=>e.kind===kind&&(kind!=='Weapon'||e.role===$('tierRole').value)).map(e=>manual?{...e,tier:manualGrade(e),score:undefined}:e);
  const ranked=data.filter(e=>e.tier==='S'),info=$('tierNote');
  const fmt=n=>Math.round(n).toLocaleString();
  const role=$('tierRole').value;
  const metric=$('weaponMetric').selectedOptions[0].textContent;
  $('weaponMetricControl').hidden=kind!=='Weapon'||role==='bag';
  info.textContent=kind==='Weapon'?weaponRoles[role]+' · '+data.filter(e=>e.tier).length+' rated · '+data.filter(e=>e.scores.length).length+' with matched swaps. '+roleNotes[role]:
    ranked.length+' S-tier skills · '+data.filter(e=>e.tier).length+' rated.';
  $('heldSettings').hidden=manual||kind!=='Weapon'||role!=='held';
  $('tierCycle').hidden=manual;
  if(manual){
    info.textContent='Your grades · '+data.filter(e=>e.tier).length+' rated. Open an entry to set its tier.';
    $('weaponMetricControl').hidden=true;
  }
  const grades=['S','A','B','C','D',undefined];
  const order=$('tierOrder').value;
  const visible=data.filter(e=>!query||(e.label+' '+e.id).toLowerCase().includes(query)).sort((a,b)=>
    (order==='name'?a.label.localeCompare(b.label):order==='hunts'?b.hunts-a.hunts:0)||grades.indexOf(a.tier)-grades.indexOf(b.tier)||
    (b.score??-1)-(a.score??-1)||b.hunts-a.hunts||a.label.localeCompare(b.label));
  drawWeaponBoard(kind==='Weapon'?visible:[]);
  const root=$('tierRows');root.replaceChildren();
  for(const e of visible.slice(0,tierLimit)){
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent=(e.tier||'Unrated')+' · '+e.label+' · '+(e.role?(e.scores.length?'Matched '+metric:e.tier?(e.role==='held'?'Swap estimate':'Mechanics estimate'):'Insufficient evidence'):e.hunts+' hunt'+(e.hunts===1?'':'s'));details.append(summary);
    if(manual){
      summary.textContent=(e.tier||'Unrated')+' · '+e.label;
      editManualGrade(details,e);details.dataset.entry=e.id;root.append(details);continue;
    }
    const para=t=>{const p=document.createElement('p');p.textContent=t;details.append(p)};
    if(e.role){
      const prior=e.prior;
      if(prior.grade)para(weaponRoles[role]+' · '+prior.grade+(role==='held'?' by swap model. ':' by mechanics. ')+prior.reason);
      else if(prior.reason)para(prior.reason+(role==='bag'?' No established bag activation for this effect.':''));
      else para('This item has no verified effect profile for this role. Comparable equipped swaps can still establish a grade.');
      if(role==='held'&&prior.projection){editHeldPools(details,e);if(weaponJudgments[prior.effect])para(weaponJudgments[prior.effect][1])}
      if(role==='bag'&&bagComparisons[prior.effect])para(bagComparisons[prior.effect]);
      if(e.scores.length)para('The displayed '+e.tier+' comes from matched '+metric+'. The suggested estimate is '+(prior.grade||'unavailable')+'.');
      const finding=archiveFindings[role]?.[prior.effect];
      if(finding)para('Nov 26 archive · '+finding+' These loadouts differed in wearer, kit or room.');
      if(role==='raid'&&raidSnapshot[prior.effect]){
        const [actor,dps]=raidSnapshot[prior.effect];
        para('Nov 24 · Scales 6 Sentry, 1:35 remaining. '+actor+' recorded '+fmt(dps)+' total DPS with this weapon family. The snapshot includes skills, gear and buffs and carries no independent weight in the grade.');
      }
      if(role==='bag')para('Check the Poet’s activation breakdown for observed bag rolls and activations per minute. This estimate excludes held stats, Wind Master weapon copying and recruit Retribution.');
    }
    const matchup=e.scores[0]||e.early;
    if(matchup)para('Against '+readableItem(matchup.peer.id)+' in '+roomLabel(matchup.v.room)+' · '+swapSummary(pairedHunts(matchup.v.samples,matchup.peer.samples)));
    if(e.scores.length){
      para('Median performance was '+(e.score*100).toFixed(1)+'% of the strongest eligible option across '+e.scores.length+' matched setup(s).');
      for(const {v,peer} of e.scores.slice(0,3))para(v.actor+' · '+roomLabel(v.room)+' · '+fmt(v.cap)+' max mana. '+e.label+' averaged '+fmt(v.dps)+' DPS over '+v.n+' hunts. '+readableItem(peer.id)+' averaged '+fmt(peer.dps)+' over '+peer.n+' hunts.');
    }else if(e.hunts){
      para('Most repeat hunts in a single eligible setup: '+e.bestRepeat+'. A measured grade needs three per option.');
      if(e.early){const {v,peer}=e.early;para('Preliminary comparison in '+roomLabel(v.room)+' on '+v.actor+': '+fmt(v.dps)+' DPS over '+v.n+' hunt(s), versus '+fmt(peer.dps)+' on '+readableItem(peer.id)+' over '+peer.n+' hunt(s).')}
      else para('No comparable alternative has a full minute in the same setup.');
    }else if(role!=='bag'||!e.role)para('No qualifying observations in this selection.');
    if(e.kind==='Weapon'&&e.ms)para('Across '+fmt(e.ms/1000)+' wearer-seconds: '+fmt(e.damage*1000/e.ms)+' wearer DPS, including '+fmt(e.natural*1000/e.ms)+' natural proc DPS and '+fmt(e.forced*1000/e.ms)+' Retribution proc DPS. Together they account for '+(e.damage?100*(e.natural+e.forced)/e.damage:0).toFixed(1)+'% of credited damage. Delayed and shared effects may have incomplete attribution.');
    if(e.kind==='Skill'&&e.ms)para('Directly credited damage: '+fmt(e.direct)+' ('+(e.damage?100*e.direct/e.damage:0).toFixed(1)+'% of the wearer’s damage). Observed casts: '+fmt(e.casts)+'. Buffs and shared effects can contribute through other skills.');
    if(e.support>0)para('Estimated weapon support: '+fmt(e.support)+' damage ('+fmt(e.support*1000/e.ms)+' DPS across recorded time).');
    if(e.role&&$('weaponMetric').value==='allies'){
      const match=e.scores[0]||e.early;
      if(match){const delta=match.v.dps-match.peer.dps;para('Estimated change in other players’ DPS with this weapon versus '+readableItem(match.peer.id)+': '+(delta>=0?'+':'')+fmt(delta)+' DPS. Compared '+match.v.n+' vs '+match.peer.n+' hunts with matching companion loadouts. This comparison includes possible uptime and survival benefits. Other differences between hunts can affect the result.')}
    }
    const mech=e.kind==='Weapon'?weaponData[tierEffect(e.id)]:null;
    if(mech)para('Client effect · '+mech.label+'. '+mech.summary+(mech.chance!=null?' Catalog base activation '+(100*mech.chance).toFixed(0)+'%, rest '+(mech.icdMs||0)/1000+'s.':''));
    details.dataset.entry=e.id;root.append(details)
  }
  $('tierMore').hidden=tierLimit>=visible.length;
}
async function updateTiers(){
  if(!$('tiers').open)return;
  if(tierLoading){tierAgain=true;return}
  tierLoading=true;const version=++tierGeneration;
  try{
    const cycle=await tierRecord(cycleKey);$('tierCycle').textContent=cycleText(cycle)+' Scheduled reviews use all rooms and matched party DPS for each equipped role.';
    const heldActual=Object.fromEntries(Object.keys(heldItemPools).map(id=>[id,storedPools(id)]));
    const study=makeTierStudy({heldSettings:heldOptions(),heldActual,room:$('tierRoom').value,basis:$('tierBasis').value,weaponBasis:$('weaponMetric').value,now:cycle?.asOf??Date.now(),asOf:cycle?.asOf??Infinity});
    await visitRunIndex('hunt',null,r=>study.add(r));
    if(version!==tierGeneration)return;tierData=study.finish();
    options($('tierRoom'),[...tierData.rooms].sort().map(r=>[r,roomLabel(r)]),'All rooms');printTierList();
  }catch(e){fail(e)}finally{tierLoading=false;if(tierAgain){tierAgain=false;updateTiers()}}
}
$('tiers').ontoggle=updateTiers;
for(const id of ['tierBasis','tierRoom','weaponMetric'])$(id).onchange=()=>{tierLimit=40;updateTiers()};
$('tierRole').onchange=()=>{tierLimit=40;printTierList()};
$('tierSearch').oninput=()=>{tierLimit=40;printTierList()};
$('tierKind').onchange=()=>{const skills=$('tierKind').value==='Skill';$('roleControl').hidden=skills;$('basisControl').hidden=!skills;$('tierDirect').disabled=!skills;$('tierAllies').disabled=skills;if(skills&&$('tierBasis').value==='allies')$('tierBasis').value='actor';if(!skills&&$('tierBasis').value==='direct')$('tierBasis').value='actor';tierLimit=40;updateTiers()};
$('tierMore').onclick=()=>{tierLimit+=40;printTierList()};
const tierUpdates=new BroadcastChannel('idletk-hunt-reviews');tierUpdates.onmessage=updateTiers;
window.addEventListener('focus',updateTiers);
if(location.hash==='#tiers')$('tiers').open=true;
function drawWeaponBoard(entries){
  const board=$('tierBoard');board.replaceChildren();board.hidden=!entries.length;
  if(!entries.length)return;
  const icons=new Set([...tierCatalog.Weapon.map(([id])=>id),...Object.keys(weaponData)]);
  for(const grade of ['S','A','B','C','D','Unrated']){
    const lane=document.createElement('div');lane.className='tierLane';lane.dataset.grade=grade;
    const heading=document.createElement('strong');heading.textContent=grade;lane.append(heading);
    const tiles=document.createElement('div');tiles.className='tierTiles';lane.append(tiles);
    const members=entries.filter(e=>(e.tier||'Unrated')===grade);
    for(const e of members){
      const tile=document.createElement('button');tile.type='button';tile.title=e.label+' · '+grade;tile.setAttribute('aria-label',tile.title);
      const base=icons.has(e.id)?e.id:e.id.replace(/^(?:(?:il|ee|sam|sa)_san_)+/,'').replace(/_p+$/,'');
      if(icons.has(base)){const icon=new Image();icon.src='weapon-icons/'+base+'.png';icon.alt='';icon.loading='lazy';icon.onerror=()=>icon.remove();tile.append(icon)}
      const name=document.createElement('span');name.textContent=e.label;tile.append(name);
      tile.onclick=()=>{
        const index=entries.indexOf(e);if(index>=tierLimit){tierLimit=index+1;printTierList()}
        const details=[...$('tierRows').children].find(d=>d.dataset.entry===e.id);
        if(details){details.open=true;details.querySelector('summary').focus();details.scrollIntoView({block:'center'})}
      };tiles.append(tile);
    }
    if(!members.length)tiles.textContent='No weapons in this tier';
    board.append(lane);
  }
}

$('tierOrder').onchange=()=>{tierLimit=40;printTierList()};

$('tierSource').onchange=()=>{tierLimit=40;printTierList()};
for(const id of ['heldGroup','heldOtherDps','heldTargets','heldFangHits','heldManaShare','heldVitaShare']){
  $(id).onchange=()=>{
    if(id==='heldGroup')$('heldOtherDps').value=$('heldGroup').value==='raid'?150:45;
    const share=$('heldVitaShare');
    share.setCustomValidity(heldOptions().manaShare+heldOptions().vitaShare>100?'Mana and vita shares must total 100% or less.':'');
    for(const input of $('heldSettings').querySelectorAll('input'))if(!input.reportValidity())return;
    updateTiers();
  };
}
window.addEventListener('storage',event=>{
  if(event.key?.startsWith(manualPrefix))printTierList();
  if(event.key?.startsWith(poolPrefix))updateTiers();
});
