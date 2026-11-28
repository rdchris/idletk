let tierRoomNames=new Map();
let tierGeneration=0,tierLimit=40,tierData=null,tierLoading=false,tierAgain=false;
const poolPrefix='idletk-held-pools:';
function storedPools(id){
  try{const p=JSON.parse(localStorage.getItem(poolPrefix+id));return p?.mana>0&&p?.vita>0?p:undefined}catch{return undefined}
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
function showTierHunts(details,samples){
  const panel=document.createElement('details'),title=document.createElement('summary');
  title.textContent='Hunt comparisons ('+samples.length+')';panel.append(title);details.append(panel);
  panel.ontoggle=()=>{
    if(!panel.open||panel.children.length>1)return;
    const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of ['Hunt','Compared with','Shared min','Weapon DPS','Peer DPS']){
      const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
    }
    for(const s of [...samples].sort((a,b)=>(b.started||0)-(a.started||0))){
      const row=body.insertRow(),link=document.createElement('button');
      link.type='button';link.textContent=s.started?new Date(s.started).toLocaleString():'Open hunt';
      link.onclick=async()=>{try{location.hash='history';openArchivePage();await showHunt(s.hunt);$('huntDetails').focus();$('huntDetails').scrollIntoView()}catch(error){fail(error)}};
      row.insertCell().append(link);
      for(const value of [readableItem(s.peer),(s.ms/60000).toFixed(1),Math.round((s.direct+s.support)*1000/s.ms).toLocaleString(),Math.round(s.peerDamage*1000/s.ms).toLocaleString()])row.insertCell().textContent=value;
    }
    const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);panel.append(wrap);
  };
}
function printTierList(){
  if(!tierData)return;
  const query=$('tierSearch').value.trim().toLowerCase(),kind=$('tierKind').value;
  const theory=kind==='Weapon'&&$('tierSource').value==='theory';
  const recommended=kind==='Weapon'&&$('tierSource').value==='recommended';
  const tested=kind==='Weapon'&&!theory;
  const emptyGrade=tested&&!recommended?'Unconfirmed':'Unrated';
  const data=[...tierData.catalog.values()].filter(e=>e.kind===kind&&(kind!=='Weapon'||e.role===$('tierRole').value)).map(e=>{
    if(theory)return {...e,tier:e.prior?.grade||undefined,score:e.prior?.projection?.score};
    if(!recommended)return e;
    const decision=weaponRecommendation(e);
    return {...e,tier:decision.grade,score:decision.score,decision};
  });
  const info=$('tierNote');
  const fmt=n=>Math.round(n).toLocaleString();
  const role=$('tierRole').value;
  const metric='weapon contribution DPS';
  const count=data.filter(e=>e.tier).length;
  $('testGroupControl').hidden=!tested||role==='four'||role==='raid';
  $('heldSettings').hidden=!theory||role!=='held';
  $('tierCycle').hidden=theory;
  if(recommended){
    const predicted=data.filter(e=>e.decision.source==='Predicted').length;
    info.textContent=weaponRoles[role]+' · '+(count-predicted)+' measured · '+predicted+' predicted · '+(data.length-count)+' unrated';
  }else if(tested){
    const observed=data.filter(e=>e.observedGrade).length;
    info.textContent=weaponRoles[role]+' · '+(count-observed)+' matched · '+observed+' observed · '+(data.length-count)+' unconfirmed. Grades use weapon damage plus credited support per second.';
  }
  else if(theory)info.textContent=weaponRoles[role]+' · '+count+' theory grades. '+roleNotes[role];
  else info.textContent=count+' skills with measured grades.';
  const grades=['S','A','B','C','D',undefined];
  const order=$('tierOrder').value;
  const visible=data.filter(e=>!query||(e.label+' '+e.id).toLowerCase().includes(query)).sort((a,b)=>
    (order==='name'?a.label.localeCompare(b.label):order==='hunts'?b.hunts-a.hunts:0)||grades.indexOf(a.tier)-grades.indexOf(b.tier)||
    (b.score??-1)-(a.score??-1)||b.hunts-a.hunts||a.label.localeCompare(b.label));
  drawWeaponBoard(kind==='Weapon'?visible:[],emptyGrade);
  const root=$('tierRows');root.replaceChildren();
  for(const e of visible.slice(0,tierLimit)){
    const details=document.createElement('details'),summary=document.createElement('summary');
    const comparisons=e.fieldSamples?.length||0;
    const status=e.observedGrade?'Observed in '+comparisons+' hunts':e.tier?'Matched '+metric:
      comparisons?comparisons+' same-hunt comparison'+(comparisons===1?'':'s'):'Needs more evidence';
    summary.textContent=(e.tier||emptyGrade)+' · '+e.label+' · '+(recommended?e.decision.source:theory?'Theory':tested?status:e.hunts+' hunts');details.append(summary);
    const para=t=>{const p=document.createElement('p');p.textContent=t;details.append(p)};
    if(theory||recommended){
      const prior=e.prior;
      if(prior.grade)para(weaponRoles[role]+' · '+prior.grade+(role==='held'?' by swap model. ':' by mechanics. ')+prior.reason);
      else if(prior.reason)para(prior.reason+(role==='bag'?' No established bag activation for this effect.':''));
      else para('This item has no verified effect profile for this role. Comparable equipped swaps can still establish a grade.');
      if(role==='held'){
        if(theory&&prior.projection)editHeldPools(details,e);
        if(weaponJudgments[prior.effect])para((e.decision?.qualitative?'Predicted from the held effect. ':'')+weaponJudgments[prior.effect][1]);
      }
      if(role==='bag'&&bagComparisons[prior.effect])para(bagComparisons[prior.effect]);
      const finding=archiveFindings[role]?.[prior.effect];
      if(finding)para('Nov 26 archive · '+finding+' These loadouts differed in wearer, kit or room.');
      if(role==='raid'&&raidSnapshot[prior.effect]){
        const [actor,dps]=raidSnapshot[prior.effect];
        para('Nov 24 · Scales 6 Sentry, 1:35 remaining. '+actor+' recorded '+fmt(dps)+' total DPS with this weapon family. The snapshot includes skills, gear and buffs and carries no independent weight in the grade.');
      }
      if(role==='bag')para('Check the Poet’s activation breakdown for observed bag rolls and activations per minute. This estimate excludes held stats, Wind Master weapon copying and recruit Retribution.');
    }
    if(!theory){
    if(tested){
      const sightings=tierData.snapshotHunts.get(e.id)?.size;
      if(sightings)para(sightings+' named snapshot'+(sightings===1?' names':'s name')+' this weapon in the damage log. Its use in this role is unverified. Snapshots can overlap recorded hunts.');
      if(e.recorded){
        const {hunts,ms,direct,support}=e.recorded;
        para(hunts+' qualifying hunt'+(hunts===1?'':'s')+' · '+(ms/60000).toFixed(1)+' wearer-minutes · '+fmt(direct)+' direct + '+fmt(support)+' support = '+fmt(direct+support)+' total weapon damage ('+fmt((direct+support)*1000/ms)+' DPS).');
      }
      if(e.directOnly){
        const {hunts,direct,ms}=e.directOnly;
        para(hunts+' older capture'+(hunts===1?'':'s')+' recorded '+fmt(direct)+' named direct damage over '+(ms/60000).toFixed(1)+' wearer-minutes. Support was unavailable in these captures, so they contribute no grade.');
      }
      if(e.observedGrade){
        para('Median contribution was '+(100*e.score).toFixed(1)+'% of the leading weapon in shared combat time across '+comparisons+' hunts. Wearers and kits can differ.');
      }else if(!e.scores.length&&comparisons){
        para(comparisons<3?'An observed grade needs three hunts with at least a minute alongside another recruit weapon.':'These comparisons have no positive damage attributed to this weapon.');
      }
      if(comparisons)showTierHunts(details,e.fieldSamples);
    }
    const matchup=e.scores[0]||e.early;
    if(matchup)para('Against '+readableItem(matchup.peer.id)+' in '+(tierRoomNames.get(matchup.v.room)||roomLabel(matchup.v.room))+' · '+swapSummary(pairedHunts(matchup.v.samples,matchup.peer.samples)));
    if(e.scores.length){
      para('Median performance was '+(e.score*100).toFixed(1)+'% of the strongest eligible option across '+e.scores.length+' matched setup(s).');
      for(const {v,peer} of e.scores.slice(0,3))para(v.actor+' · '+(tierRoomNames.get(v.room)||roomLabel(v.room))+' · '+fmt(v.cap)+' max mana. '+e.label+' averaged '+fmt(v.dps)+' DPS over '+v.n+' hunts. '+readableItem(peer.id)+' averaged '+fmt(peer.dps)+' over '+peer.n+' hunts.');
    }else if(e.hunts&&(!tested||!e.observedGrade)){
      para('The largest matched setup has '+e.bestRepeat+' eligible hunt'+(e.bestRepeat===1?'':'s')+' for this option. A matched grade needs three per option.');
      if(e.early){const {v,peer}=e.early;para('Preliminary comparison in '+(tierRoomNames.get(v.room)||roomLabel(v.room))+' on '+v.actor+': '+fmt(v.dps)+' DPS over '+v.n+' hunt(s), versus '+fmt(peer.dps)+' on '+readableItem(peer.id)+' over '+peer.n+' hunt(s).')}
      else if(!tested)para('No eligible comparison yet. Each option needs a minute of attributable damage per hunt in the same setup.');
    }else if(!e.hunts)para('No qualifying observations in this selection.');
    if(e.kind==='Skill'&&e.ms)para('Directly credited damage: '+fmt(e.direct)+' ('+(e.damage?100*e.direct/e.damage:0).toFixed(1)+'% of the wearer’s damage). Observed casts: '+fmt(e.casts)+'. Buffs and shared effects can contribute through other skills.');
    if(tested&&e.scores.length){
      const {v,peer}=e.scores[0];
      for(const sample of [v,peer]){
        para(readableItem(sample.id)+' · '+fmt(sample.direct)+' direct + '+fmt(sample.support)+' support = '+fmt(sample.damage)+' contributed damage over '+(sample.ms/60000).toFixed(1)+' minutes. Whole-party DPS: '+fmt(sample.partyDamage*1000/sample.ms)+'.');
      }
    }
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
    const cycle=await readTierCycle();$('tierCycle').textContent=cycleText(cycle)+' Tiger Palace hunts are excluded.';
    const theory=$('tierSource').value==='theory';
    const model=theory?{heldSettings:heldOptions(),heldActual:Object.fromEntries(Object.keys(heldItemPools).map(id=>[id,storedPools(id)]))}:{};
    const study=makeTierStudy({...model,room:$('tierRoom').value,basis:$('tierBasis').value,testGroup:!theory&&['held','bag'].includes($('tierRole').value)?$('testGroup').value:'all',now:cycle?.asOf??Date.now(),asOf:cycle?.asOf??Infinity});
    const choices=new Map();
    await visitEvidenceIndex('hunt',null,r=>{addRoomChoice(choices,r);study.add(r)});
    if(version!==tierGeneration)return;tierData=study.finish();
    const labels=roomChoices(choices,tierData.rooms);
    tierRoomNames=new Map(labels);
    options($('tierRoom'),labels,'All rooms');printTierList();
  }catch(e){fail(e)}finally{tierLoading=false;if(tierAgain){tierAgain=false;updateTiers()}}
}
$('tiers').ontoggle=updateTiers;
for(const id of ['tierBasis','tierRoom','testGroup'])$(id).onchange=()=>{tierLimit=40;updateTiers()};
$('tierRole').onchange=()=>{tierLimit=40;updateTiers()};
$('tierSearch').oninput=()=>{tierLimit=40;printTierList()};
$('tierKind').onchange=()=>{const skills=$('tierKind').value==='Skill';$('tierSource').disabled=skills;$('tierSource').value=skills?'confirmed':'recommended';$('roleControl').hidden=skills;$('basisControl').hidden=!skills;$('tierDirect').disabled=!skills;$('tierAllies').disabled=skills;if(skills&&$('tierBasis').value==='allies')$('tierBasis').value='actor';if(!skills&&$('tierBasis').value==='direct')$('tierBasis').value='actor';tierLimit=40;updateTiers()};
$('tierMore').onclick=()=>{tierLimit+=40;printTierList()};
const tierUpdates=new BroadcastChannel('idletk-hunt-reviews');tierUpdates.onmessage=updateTiers;
window.addEventListener('focus',updateTiers);
if(location.hash==='#tiers')$('tiers').open=true;
function drawWeaponBoard(entries,emptyGrade){
  const board=$('tierBoard');board.replaceChildren();board.hidden=!entries.length;
  if(!entries.length)return;
  const icons=new Set([...tierCatalog.Weapon.map(([id])=>id),...Object.keys(weaponData)]);
  for(const grade of ['S','A','B','C','D',emptyGrade]){
    const lane=document.createElement('div');lane.className='tierLane';lane.dataset.grade=grade;
    const heading=document.createElement('strong');heading.textContent=grade;lane.append(heading);
    const tiles=document.createElement('div');tiles.className='tierTiles';lane.append(tiles);
    const members=entries.filter(e=>(e.tier||emptyGrade)===grade);
    for(const e of members){
      const tile=document.createElement('button');tile.type='button';tile.title=e.label+' · '+grade+(e.observedGrade&&$('tierSource').value==='confirmed'?' · Observed':'');tile.setAttribute('aria-label',tile.title);
      const base=icons.has(e.id)?e.id:e.id.replace(/^(?:(?:il|ee|sam|sa)_san_)+/,'').replace(/_p+$/,'');
      if(icons.has(base)){const icon=new Image();icon.src='weapon-icons/'+base+'.png';icon.alt='';icon.loading='lazy';icon.onerror=()=>icon.remove();tile.append(icon)}
      const name=document.createElement('span');name.textContent=e.label;tile.append(name);
      if(e.decision&&e.tier){const source=document.createElement('small');source.className='tierSourceLabel';source.textContent=e.decision.source;tile.append(source);tile.setAttribute('aria-label',tile.title+' · '+e.decision.source)}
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

$('tierSource').onchange=()=>{tierLimit=40;updateTiers()};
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
  if(event.key?.startsWith(poolPrefix))updateTiers();
});
