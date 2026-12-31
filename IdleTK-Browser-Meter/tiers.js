const tierPageSize=15;
const tierNumber = {format: n => meterNumber(n, 2)};

let tierLimit=tierPageSize,tierData=null,tierEvidence=null,tierRequest=0,tierReading=false;
let tierCatalogStudy=null,tierPreview=false;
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
    manaShare:$('heldManaShare').valueAsNumber,vitaShare:$('heldVitaShare').valueAsNumber,buffRealized:$('heldBuffRealized').valueAsNumber};
}
function tierSupportLabel(id,fallback='Support'){
  return tierDamageBuffs[id]?.label||tierDebuffLabel(id)||fallback;
}
function showTierHunts(details,samples,id){
  const panel=document.createElement('details'),title=document.createElement('summary');
  title.textContent='Hunt comparisons ('+samples.length+')';panel.append(title);details.append(panel);
  panel.ontoggle=()=>{
    if(!panel.open||panel.children.length>1)return;
    const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of ['Hunt','Compared with','Shared min','Direct DPS',tierSupportLabel(id)+' DPS','Total weapon DPS','Peer DPS','Order-adjusted DPS / peer']){
      const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
    }
    for(const s of [...samples].sort((a,b)=>(b.started||0)-(a.started||0))){
      const row=body.insertRow(),link=document.createElement('button');
      link.type='button';link.textContent=s.started?new Date(s.started).toLocaleString():'Open hunt';
      link.onclick=()=>openArchivedHunt(s.hunt).catch(fail);
      row.insertCell().append(link);
      const dps=damage=>meterNumber(Math.round(damage*1000/s.ms));
      for(const value of [readableItem(s.peer),(s.ms/60000).toFixed(1),dps(s.direct),dps(s.support),dps(s.direct+s.support),dps(s.peerDamage),
        s.discount||s.peerDiscount?dps(s.direct-s.discount)+' / '+dps(s.peerDamage-s.peerDiscount):'—'])row.insertCell().textContent=value;
    }
    const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);panel.append(wrap);
  };
}
function tierRowReading(entry, theory) {
  if (!theory && entry.scores.length) {
    const count = entry.scores.length;
    return (100 * entry.score).toFixed(1) + (entry.role==='held'?'% of the best matched party DPS · ':'% of the best matched option · ') + count + ' matched setup' + (count === 1 ? '' : 's');
  }
  if (!theory && entry.observedGrade) {
    return (100 * entry.score).toFixed(1) + '% of the leading recruit weapon · ' + entry.fieldSamples.length + ' same-hunt comparisons';
  }
  const prior = entry.prior, projection = prior?.projection;
  if (theory || entry.decision?.source === 'Predicted') {
    if (projection && !projection.incomplete) {
      const signed = (projection.delta > 0 ? '+' : '') + tierNumber.format(projection.delta);
      const buff=tierDamageBuffs[prior.effect],label=tierDebuffLabel(prior.effect);
      const bonus=buff?' · includes '+tierNumber.format(projection.buffDps)+' '+buff.label+' DPS':
        label?' · includes '+tierNumber.format(projection.debuffDps)+' '+label.toLowerCase()+' DPS':'';
      const swap=projection.reference?'reference loadout':signed+' party DPS vs. reference';
      return tierNumber.format(projection.contribution)+' DPS from the main hand · '+tierNumber.format(projection.soniaManaDps)+' from mana on Sonia’s spells · '+swap+' · '+(100*projection.score).toFixed(1)+'% of reference'+bonus;
    }
    if (entry.decision?.qualitative) return weaponJudgments[prior.effect][1];
    if (projection?.incomplete) return tierNumber.format(Math.max(0, projection.baselineProc - projection.poolDelta)) + ' effect DPS needed to break even';
    if (prior?.reason) return prior.reason;
  }
  if (entry.recorded) return 'Awaiting comparable hunts';
  if (entry.unmeasuredBuff) return tierDamageBuffs[entry.id].label+' DPS unmeasured in these hunts';
  if (entry.directOnly) return 'Direct damage recorded · support credit unavailable';
  if (entry.kind === 'Skill' && entry.ms) return tierNumber.format(1000 * entry.direct / entry.ms) + ' direct skill DPS · awaiting matched swaps';
  if (entry.hunts) return 'Seen in captures · awaiting qualifying comparisons';
  if (!theory && entry.role && tierData.snapshotHunts.has(entry.id)) return 'Named in a snapshot · weapon use unverified';
  return theory ? 'No role-specific prediction' : 'No qualifying hunt evidence';
}

function tierRowSummary(entry, theory, estimate) {
  const summary = document.createElement('summary');
  const grade = document.createElement('b');
  grade.className = 'tierGrade';
  grade.dataset.grade = entry.tier || '';
  grade.textContent = entry.tier || '—';
  grade.setAttribute('aria-label', entry.tier ? 'Tier ' + entry.tier : 'Ungraded');
  const title = document.createElement('span'), name = document.createElement('strong'), source = document.createElement('small');
  title.className = 'tierItem';
  name.textContent = entry.label;
  const basis = theory ? (entry.tier ? 'Theory' : 'Unrated') :
    entry.decision?.source || (entry.observedGrade ? 'Observed' : entry.tier ? 'Matched' : 'Ungraded');
  source.textContent = basis + (!theory && entry.hunts ? ' · ' + entry.hunts + (entry.hunts === 1 ? ' hunt' : ' hunts') : '');
  title.append(name, source);
  const figure = document.createElement('span');
  figure.className = 'tierFigure';
  if (entry.kind === 'Weapon') {
    const weapon=rankWeapon(entry.id);
    if(weapon.icon)figure.append(weaponImage(weapon));
  }
  const reading = document.createElement('span');
  reading.className = 'tierReading';
  reading.textContent = tierRowReading(entry, theory);
  if (!theory && entry.recorded) {
    const {direct, support, ms} = entry.recorded;
    const dps = damage => tierNumber.format(1000 * damage / ms);
    const recorded = document.createElement('span');
    recorded.className = 'tierEstimate';
    recorded.textContent = (entry.role==='held'?'Recorded weapon effects':'Recorded weapon DPS')+' · '+dps(direct+support)+' total · '+dps(direct)+' direct · '+dps(support)+' credited '+tierSupportLabel(entry.id).toLowerCase();
    reading.append(recorded);
  }
  if(!theory&&entry.positions){
    for(const [label,p] of Object.entries(entry.positions)){
      const line=document.createElement('span');
      line.className='tierEstimate';
      line.textContent=label+' · '+tierNumber.format(p.damage)+' credited'+(p.turns?
        ' · '+p.denied+'/'+p.turns+' turns lost'+(p.lost+p.targets?' · '+p.lost+'/'+(p.lost+p.targets)+' targets lost':' · no targets'):'');
      reading.append(line);
    }
  }
  if (estimate?.unavailable) {
    const reference = document.createElement('span');
    reference.className = 'tierEstimate';
    reference.textContent = estimate.basis;
    reading.append(reference);
  } else if (estimate) {
    const reference = document.createElement('span'), total = document.createElement('strong');
    reference.className = 'tierEstimate';
    total.textContent = (entry.role==='four'?recruitDpsReference.label:poetDpsReference.label) + ' · ' + tierNumber.format(estimate.total) + (estimate.incomplete ? ' DPS priced' : ' DPS');
    const breakdown = document.createElement('span');
    breakdown.className = 'tierEstimateBreakdown';
    const trigger=entry.role==='four'?['Retribution',estimate.retribution]:['Poet overcharge',estimate.overcharge];
    const components=[['Natural proc',estimate.natural],trigger,[tierSupportLabel(entry.id,'Support / passive')+' DPS',estimate.support]];
    if(entry.role==='held')components.push(['Sonia’s mana-scaled spells',estimate.soniaManaDps],['Other mana / vita DPS',estimate.otherPoolDps]);
    for (const [label, value] of components) {
      const part = document.createElement('span');
      part.textContent = label + ' ' + tierNumber.format(value);
      breakdown.append(part);
    }
    reference.append(total, breakdown);
    if (estimate.recording) {
      const other = document.createElement('span');
      other.className = 'tierEstimateBreakdown';
      other.textContent = 'Another Scales 6 hunt · ' + tierNumber.format(estimate.recording.dps) + ' recorded DPS';
      reference.append(other);
    }
    reading.append(reference);
  }
  summary.append(grade, figure, title, reading);
  return summary;
}

function tierMode() {
  const weapon = $('tierKind').value === 'Weapon';
  const source = $('tierSource').value;
  return {weapon, role: $('tierRole').value, theory: weapon && source === 'theory', recommended: weapon && source === 'recommended'};
}

function weaponRoleDps(id,role,estimate){
  const held=role==='held'?estimate:poetDpsFor(id,'held');
  const bag=role==='bag'?estimate:poetDpsFor(id,'bag');
  const recruit=role==='four'?estimate:recruitDpsFor(id);
  if(!held||!bag||!recruit)return '';
  const effect=m=>tierNumber.format(m.total)+' DPS'+(m.incomplete?' priced':'');
  return 'Scales 6 by role · Dec 2 Sonia held '+effect(held)+' · Dec 2 Sonia bag '+
    (bag.unavailable?'unavailable':effect(bag))+' · Nov 30 recruit '+effect(recruit)+'.';
}

function syncTierControls() {
  const {weapon, role, theory} = tierMode();
  $('sourceControl').hidden = !weapon;
  $('roleControl').hidden = !weapon;
  $('basisControl').hidden = weapon;
  $('tierRoomControl').hidden = theory;
  $('testGroupControl').hidden = !weapon || theory || !['held', 'bag'].includes(role);
  $('heldSettings').hidden = !theory || role !== 'held';
  $('tierSeen').disabled = theory;
  if (theory && $('tierScope').value === 'seen') $('tierScope').value = 'rated';
  $('tierHuntOrder').disabled = theory;
  if (theory && $('tierOrder').value === 'hunts') $('tierOrder').value = 'score';
  $('tierCycle').hidden = theory;
  if(theory)$('tierLatestChanges').hidden=true;
  $('tierSearch').placeholder = weapon ? 'Weapon name' : 'Skill name';
}

function printTierList(){
  if(!tierData)return;
  const query=$('tierSearch').value.trim().toLowerCase(),kind=$('tierKind').value;
  const {weapon,role,theory,recommended}=tierMode(),tested=weapon&&!theory;
  const recruitReference=weapon&&role==='four';
  const poetReference=weapon&&(role==='held'||role==='bag');
  const reference=recruitReference?recruitDpsReference:poetReference?poetDpsReference:null;
  const data=[...tierData.catalog.values()].filter(e=>e.kind===kind&&(!weapon||e.role===role)).map(e=>{
    if(theory)return {...e,tier:e.prior?.grade||undefined,score:e.prior?.score??e.prior?.projection?.score};
    if(!recommended)return e;
    const decision=weaponRecommendation(e);
    return {...e,tier:decision.grade,score:decision.score,decision};
  });
  const fmt=n=>meterNumber(Math.round(n));
  const grades=['S','A','B','C','D',undefined];
  const order=$('tierOrder').value;
  const scope=$('tierScope').value;
  const visible=data.filter(e=>{
    if(scope==='seen' && !e.hunts)return false;
    if(query)return (e.label+' '+e.id).toLowerCase().includes(query) || (weapon && tierFamily(query)===e.id);
    return scope==='all' || e.tier || (!theory && (e.hunts || (weapon && tierData.snapshotHunts.has(e.id))));
  }).sort((a,b)=>
    (order==='name'?a.label.localeCompare(b.label):order==='hunts'?b.hunts-a.hunts:0)||grades.indexOf(a.tier)-grades.indexOf(b.tier)||
    (b.score??-1)-(a.score??-1)||b.hunts-a.hunts||a.label.localeCompare(b.label));
  const graded=visible.filter(e=>e.tier);
  const counts=[];
  if(recommended)counts.push(graded.filter(e=>e.decision.source==='Predicted').length+' predicted');
  if(theory)counts.push(graded.length+' predicted');
  else if(tierPreview)counts.push('loading hunt evidence…');
  else {
    counts.push(graded.filter(e=>e.scores.length).length+' matched');
    if(weapon)counts.push(graded.filter(e=>e.observedGrade).length+' observed');
  }
  if(visible.length>graded.length)counts.push((visible.length-graded.length)+' ungraded');
  $('tierNote').textContent=(weapon?weaponRoles[role]:'Skill comparisons')+' · '+counts.join(' · ');
  let context;
  if(theory&&role==='held'){
    const scenario=$('heldGroup').value==='four'?'four-person party':'raid';
    context='Custom swaps use the selected '+scenario+' assumptions. An S starts at 95% of reference party DPS.';
  }else if(recommended&&role==='held'){
    context=roleNotes.held+' Default predictions use the Dec 2 Scales 6 sample. An S starts at 95% of reference party DPS.';
  }else if(recommended||theory)context=roleNotes[role];
  else if(weapon&&role==='held')context='Matched main-hand grades compare whole-party Sentry DPS with the same party, other gear and build. This includes changes to Sonia’s spells and allies’ damage from her equipped stats.';
  else if(weapon)context='Hunts measure the weapon’s direct damage and credited support per second in Sentry rooms.';
  else context='Matched skill swaps compare '+$('tierBasis').selectedOptions[0].textContent+' in the same setup.';
  if(!theory&&['four','raid'].includes(role))context+=' Matched swaps keep companion order fixed when known. Observed grades compare Retribution at the lower share of targets left alive. Natural and support damage stay unchanged. Older hunts lack order data.';
  if(reference)context+=' Expand a weapon for the fixed Scales 6 assumptions and evidence.';
  $('tierContext').textContent=context;
  const root=$('tierRows');
  const openEntries=new Set([...root.querySelectorAll('details[data-entry][open]')].map(d=>d.dataset.entry));
  const focused=document.activeElement?.closest('#tierRows > details')?.dataset.entry;
  root.replaceChildren();
  for(const e of visible.slice(0,tierLimit)){
    const estimate=recruitReference?recruitDpsFor(e.id):poetReference?poetDpsFor(e.id,role):null;
    const details=document.createElement('details'),summary=tierRowSummary(e,theory,estimate);
    details.append(summary);
    const comparisons=e.fieldSamples?.length||0;
    const para=t=>{const p=document.createElement('p');p.textContent=t;details.append(p)};
    if(estimate){
      const comparison=weaponRoleDps(e.id,role,estimate);
      if(comparison)para(comparison);
    }
    if(estimate&&!estimate.unavailable){
      const recording=estimate.recording;
      const range=Number.isFinite(estimate.low)&&estimate.low!==estimate.high?' · '+(recording?.rangeLabel||'Modeled range')+' '+tierNumber.format(estimate.low)+'–'+tierNumber.format(estimate.high)+' DPS':'';
      const hunts=estimate.hunts?' · '+estimate.hunts+' comparable hunt'+(estimate.hunts===1?'':'s'):'';
      para(reference.label+' · '+estimate.basis+range+hunts+'.');
      para(reference.setup+' '+reference.scope);
      if(role==='held'){
        const signed=n=>(n>0?'+':'')+tierNumber.format(n);
        para(readableItem(estimate.edition)+'. '+fmt(estimate.flatMana)+' flat item mana. Equipped pools are '+fmt(estimate.mana)+' mana and '+fmt(estimate.vita)+' vita. Compared with an empty main hand and the charm equipped, pool changes add '+signed(estimate.gearDps)+' DPS across the party, including '+signed(estimate.soniaManaDps)+' from Sonia’s mana-scaled spells.'+
          (estimate.delta===null?' Net swap DPS needs the remaining effect estimate.':' Net swap '+signed(estimate.delta)+' party DPS against Sa San Dark Staff+++.'));
      }
      if(Number.isFinite(estimate.effective))para(tierNumber.format(estimate.effective)+' effective DPS recorded after accounting for overkill.');
      if(estimate.note)para(estimate.note);
      if(recording){
        const {date,mana,ms,retributionDamage,supportDamage,hits,casts}=recording;
        const dps=damage=>tierNumber.format(damage*1000/ms);
        para(date+' · Scales 6 · '+tierNumber.format(mana)+' max mana · '+(ms/60000).toFixed(1)+' minutes. '+dps(retributionDamage)+' Retribution DPS at '+(hits/casts).toFixed(1)+' targets per cast and '+dps(supportDamage)+' support DPS.');
      }
    }
    if(theory||recommended){
      const prior=e.prior;
      if(prior.grade)para(weaponRoles[role]+' · '+prior.grade+(role==='held'?' by swap model. ':' by mechanics. ')+prior.reason);
      else if(prior.reason)para(prior.reason);
      else para('This item has no verified effect profile for this role. Comparable equipped swaps can still establish a grade.');
      if(role==='held'){
        if(theory&&prior.projection)editHeldPools(details,e);
        if(weaponJudgments[prior.effect])para((e.decision?.qualitative?'Predicted from the held effect. ':'')+weaponJudgments[prior.effect][1]);
      }
      const finding=archiveFindings[role]?.[prior.effect];
      if(finding)para('Nov 26 archive · '+finding+' These loadouts differed in wearer, kit or room.');
      if(role==='raid'&&raidSnapshot[prior.effect]){
        const [actor,dps]=raidSnapshot[prior.effect];
        para('Nov 24 · Scales 6 Sentry, 1:35 remaining. '+actor+' recorded '+fmt(dps)+' total DPS with this weapon family. The snapshot includes skills, gear and buffs and carries no independent weight in the grade.');
      }
      if(role==='bag')para('Check the game’s character panel for both active relics. The activation breakdown pools rolls for copies of the same family.');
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
      if(e.unmeasuredBuff){
        const {hunts,ms}=e.unmeasuredBuff;
        para(hunts+' hunt'+(hunts===1?'':'s')+' over '+(ms/60000).toFixed(1)+' wearer-minutes lacked a separate Vanish damage reading. Matched main-hand swaps can still measure its effect on whole-party DPS.');
      }
      if(e.orderSkipped)para(e.orderSkipped+' pair comparisons omitted because earlier kills left too little evidence to compare eruptions.');
      if(e.fieldSamples?.some(s=>s.discount||s.peerDiscount))para('Order adjustment applies only to the score. Each weapon keeps the same fraction of its original target opportunities. The hunt table shows measured DPS alongside the adjusted comparison.');
      if(e.observedGrade){
        para('Median contribution was '+(100*e.score).toFixed(1)+'% of the leading weapon in shared combat time across '+comparisons+' hunts. Wearers and kits can differ.');
      }else if(!e.scores.length&&comparisons){
        para(comparisons<3?'An observed grade needs three hunts with at least a minute alongside another recruit weapon.':'These comparisons have no positive damage attributed to this weapon.');
      }
      if(comparisons)showTierHunts(details,e.fieldSamples,e.id);
    }
    const matchup=e.scores[0]||e.early;
    if(matchup)para('Against '+readableItem(matchup.peer.id)+' in '+roomLabel(matchup.v.room,matchup.v.cave)+' · '+swapSummary(pairedHunts(matchup.v.samples,matchup.peer.samples)));
    if(e.scores.length){
      para('Median performance was '+(e.score*100).toFixed(1)+'% of the strongest eligible option across '+e.scores.length+' matched setup(s).');
      for(const {v,peer} of e.scores.slice(0,3))para(v.actor+' · '+roomLabel(v.room,v.cave)+' · '+fmt(v.cap)+' max mana. '+e.label+' averaged '+fmt(v.dps)+' DPS over '+v.n+' hunts. '+readableItem(peer.id)+' averaged '+fmt(peer.dps)+' over '+peer.n+' hunts.');
    }else if(e.hunts&&(!tested||!e.observedGrade)){
      para('The largest matched setup has '+e.bestRepeat+' eligible hunt'+(e.bestRepeat===1?'':'s')+' for this option. A matched grade needs three per option.');
      if(e.early){const {v,peer}=e.early;para('Preliminary comparison in '+roomLabel(v.room,v.cave)+' on '+v.actor+': '+fmt(v.dps)+' DPS over '+v.n+' hunt(s), versus '+fmt(peer.dps)+' on '+readableItem(peer.id)+' over '+peer.n+' hunt(s).')}
      else if(!tested)para('No eligible comparison yet. Each option needs a minute of attributable damage per hunt in the same setup.');
    }else if(!e.hunts)para('No qualifying observations in this selection.');
    if(e.kind==='Skill'&&e.ms)para('Directly credited damage: '+fmt(e.direct)+' ('+(e.damage?100*e.direct/e.damage:0).toFixed(1)+'% of the wearer’s damage). Observed casts: '+fmt(e.casts)+'. Buffs and shared effects can contribute through other skills.');
    if(tested&&e.scores.length){
      const {v,peer}=e.scores[0];
      for(const sample of [v,peer]){
        para(readableItem(sample.id)+' · '+fmt(sample.direct)+' direct + '+fmt(sample.support)+' support = '+fmt(sample.direct+sample.support)+' credited weapon damage over '+(sample.ms/60000).toFixed(1)+' minutes. Whole-party DPS: '+fmt(sample.partyDamage*1000/sample.ms)+'.');
      }
    }
    }
    const mech=e.kind==='Weapon'?weaponData[tierEffect(e.id)]:null;
    if(mech)para('Client effect · '+mech.label+'. '+mech.summary+(mech.chance!=null?' Catalog base activation '+(100*mech.chance).toFixed(0)+'%, rest '+(mech.icdMs||0)/1000+'s.':''));
    details.dataset.entry=e.id;
    details.open=openEntries.has(e.id);
    root.append(details);
    if(focused===e.id)summary.focus({preventScroll:true});
  }
  if(!visible.length){
    const empty=document.createElement('p');
    empty.className='tierEmpty';
    empty.textContent=tierPreview?'Loading hunt evidence…':query?'No '+kind.toLowerCase()+' matches “'+$('tierSearch').value.trim()+'”'+(scope==='seen'?' in your selected hunts.':'.'):
      weapon?'No weapon evidence for this selection. A matched grade needs three comparable hunts per weapon.':
      'No skill evidence for this selection. Record Sentry hunts with a skill swap on the same wearer to compare builds.';
    if(!query&&tested&&!recommended){
      const button=document.createElement('button');button.type='button';button.textContent='View recommendations';
      button.onclick=()=>{$('tierSource').value='recommended';$('tierScope').value='rated';selectTierView()};
      empty.append(' ',button);
    }
    root.append(empty);
  }
  const remaining=visible.length-tierLimit;
  $('tierMore').hidden=remaining<=0;
  $('tierMore').textContent='Show '+Math.min(tierPageSize,Math.max(0,remaining))+' more ('+visible.length+' total)';
}

function tierFilters(){
  const {weapon,role}=tierMode();
  return {room:$('tierRoom').value,basis:weapon?'actor':$('tierBasis').value,
    testGroup:weapon&&['held','bag'].includes(role)?$('testGroup').value:'all'};
}
function showLatestTierReview(cycle){
  const last=cycle?.last?.metric===tierReviewMetric?cycle.last:null;
  const changes=last?.changes.filter(c=>c.kind==='Weapon')||[];
  const date=last?.end?new Date(last.end).toLocaleString():'';
  $('tierCycle').textContent=cycleText(cycle)+(date?' '+date+'.':'')+' Tiger Palace hunts are excluded.'+
    (hideOverkill&&last?' Published tier reviews use full-hit damage.':'');
  $('tierLatestChanges').hidden=!changes.length;
  const rows=$('tierChangeRows');
  rows.replaceChildren();
  for(const change of changes){
    const row=document.createElement('li');
    row.textContent=change.name+' · '+change.previous+' → '+change.next+' · '+change.reason;
    rows.append(row);
  }
}
async function updateTiers(){
  if($('tiers').hidden)return;
  const request=++tierRequest;
  syncTierControls();
  if(tierMode().theory){
    tierPreview=false;
    const heldActual=Object.fromEntries(Object.keys(heldItemPools).map(id=>[id,storedPools(id)]));
    tierData=makeTierStudy({heldSettings:heldOptions(),heldActual}).finish();
    printTierList();return;
  }
  const filters=tierFilters();
  const effective=hideOverkill,key=JSON.stringify([effective,filters]);
  if(key!==tierEvidence?.key || tierData!==tierEvidence?.data){
    tierPreview=tierMode().recommended;
    $('tierCycle').textContent='';
    $('tierLatestChanges').hidden=true;
    if(tierPreview){
      tierCatalogStudy??=makeTierStudy().finish();
      tierData=tierCatalogStudy;printTierList();
    }else{
      tierData=null;$('tierRows').replaceChildren();$('tierMore').hidden=true;
      $('tierNote').textContent='Loading hunt evidence…';$('tierContext').textContent='';
    }
  }
  if(tierReading)return;
  tierReading=true;
  try{
    const cycle=effective?await tierRecord(cycleKey):await readTierCycle();
    if(request!==tierRequest)return;
    const study=makeTierStudy({...filters,now:cycle?.asOf??Date.now(),asOf:cycle?.asOf??Infinity});
    const choices=new Map();
    const waiting=new Set(cycle?.pending.map(h=>h.id));
    await visitEvidenceIndex('hunt',null,row=>{addRoomChoice(choices,row);if(!waiting.has(row.hunt))study.add(row)},effective);
    if(request!==tierRequest||$('tiers').hidden)return;
    tierData=study.finish();
    tierPreview=false;
    showLatestTierReview(cycle);
    const labels=roomChoices(choices,tierData.rooms);
    options($('tierRoom'),labels,'All rooms');
    if(filters.room!==$('tierRoom').value){tierRequest++;return}
    tierEvidence={key,data:tierData,cycle};printTierList();
  }catch(error){
    if(request===tierRequest){
      if(tierPreview){
        tierPreview=false;
        $('tierCycle').textContent='Hunt evidence unavailable. Use Refresh to try again.';
      }
      $('tierNote').textContent='Hunt evidence could not be loaded. Use Refresh to try again.';
      fail(error);
    }
  }finally{
    tierReading=false;
    if(request!==tierRequest&&!tierMode().theory)updateTiers();
  }
}
function selectTierView(){
  tierLimit=tierPageSize;syncTierControls();
  if(!tierReading&&!tierMode().theory&&!tierEvidence?.stale&&tierEvidence?.key===JSON.stringify([hideOverkill,tierFilters()])){
    tierPreview=false;tierData=tierEvidence.data;showLatestTierReview(tierEvidence.cycle);printTierList();
  }else updateTiers();
}
for(const id of ['tierBasis','tierRoom','testGroup','tierRole','tierSource','tierKind'])$(id).onchange=selectTierView;
for(const id of ['tierOrder','tierScope'])$(id).onchange=()=>{tierLimit=tierPageSize;printTierList()};
$('tierSearch').oninput=()=>{tierLimit=tierPageSize;printTierList()};
$('tierMore').onclick=()=>{tierLimit+=tierPageSize;printTierList()};
const tierUpdates=new BroadcastChannel('idletk-hunt-reviews');
function refreshTierEvidence(){
  if(tierEvidence)tierEvidence.stale=true;
  updateTiers();
}
tierUpdates.onmessage=refreshTierEvidence;
window.addEventListener('focus',refreshTierEvidence);
for(const id of ['heldGroup','heldOtherDps','heldTargets','heldFangHits','heldManaShare','heldVitaShare','heldBuffRealized']){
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
