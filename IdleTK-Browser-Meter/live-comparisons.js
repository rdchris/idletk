// One completed hunt supplies all eight reference readings in each comparison.
function livePartyReference(hunt){
  const gear=Object.entries(hunt.people).filter(([,member])=>member.roster)
    .map(([name,member])=>[name,member.equipped||'']).sort(([a],[b])=>a.localeCompare(b));
  return {gear,control:live.partySetup||''};
}

function differentRecordedSetup(hunt,segments,current){
  const timed=[...segments.values()].filter(segment=>segment.duration>0);
  if(!timed.length)return false;
  const controls=new Set(timed.map(segment=>segment.control).filter(Boolean));
  if(controls.size>1)return false;
  if(current.control&&controls.size&&timed.every(segment=>segment.control)){
    return !controls.has(current.control);
  }
  // Legacy captures can still prove a change of member or held weapon.
  if(!current.gear.length||!timed.every(segment=>segment.size===hunt.members.size))return false;
  if(hunt.members.size!==current.gear.length||current.gear.some(([name])=>!hunt.members.has(name)))return true;
  return current.gear.some(([name,weapon])=>{
    const items=hunt.members.get(name);
    return identifiedPartyWeapon(weapon)&&items.size===1&&[...items].every(item=>
      identifiedPartyWeapon(item)&&item!==readableItem(weapon));
  });
}

async function readLiveReferences(current,id,start){
  let last=null,best=null;
  const now=Date.now();
  await visitHuntSummaries((h,segments)=>{
    if(!h.complete||h.excluded||h.id===id||!(h.ms>0)||!(h.ended>0)||h.ended>now)return;
    if(h.ended<=start&&(!last||newestHunt(h,last)<0)&&differentRecordedSetup(h,segments,current))last=h;
    if(meetsPartyRankMinimum(h.confirmedSentryMs)&&Number.isFinite(h.standardDps)&&
      (!best||h.standardDps>best.standardDps||(h.standardDps===best.standardDps&&newestHunt(h,best)<0)))best=h;
  },true,{includeExcluded:false});
  const withRoster=h=>h&&{...h,members:rankedHuntRoster(h)};
  const profiles=new Map();
  last=withRoster(last);
  best=withRoster(best);
  // Class sprites remain available if an older hunt has no portrait and its profile cannot be read.
  await loadLineupProfiles([last?.members||[],best?.members||[]],profiles).catch(()=>{});
  return {last,best,profiles};
}

function referenceReadings(hunt,bar){
  return {totalDps:hunt.standardDps,dps:hunt.sentryDps,xpPerHour:hunt.rate,xpPerHourWithoutCharms:hunt.rankRate,
    ...meterBarEstimates(bar,hunt.rate),elapsed:hunt.ms,sentryShare:hunt.sentryPct};
}

const comparisonTimers=new Set(['xpRemaining','xpFullTime','elapsed']);
function comparisonReading(key,value){
  if(!Number.isFinite(value))return '—';
  if(comparisonTimers.has(key))return duration(value);
  if(key==='sentryShare')return formatSentryPercent(value);
  return displayValue(value);
}

function liveDifference(key,value,reference){
  if(!Number.isFinite(value)||!Number.isFinite(reference))return {text:'—',tone:'even'};
  let change=value-reference;
  if(comparisonTimers.has(key))change=(Math.floor(value/1000)-Math.floor(reference/1000))*1000;
  const sign=change>0?'+':change<0?'−':'',amount=Math.abs(change);
  let text;
  if(key==='sentryShare')text=(amount>0&&amount<0.05?'<0.1':comparisonNumber.format(amount))+' pp';
  else if(comparisonTimers.has(key))text=duration(amount);
  else text=amount>0&&amount<0.05?'<0.1':amount<10?comparisonNumber.format(amount):displayValue(amount);
  const favorable=key==='xpRemaining'||key==='xpFullTime'?-change:change;
  return {text:sign+text,tone:favorable>0?'up':favorable<0?'down':'even'};
}

function createComparisonCells(grid){
  const cells=new Map();
  for(const source of $('meterMetrics').children){
    const group=lineupElement(grid,'section');
    lineupElement(group,'h3','',source.querySelector('h2').textContent);
    const pair=lineupElement(group,'div','metrics');
    for(const metric of source.querySelectorAll('.metrics>div')){
      const cell=lineupElement(pair,'div'),key=metric.querySelector('strong').id;
      lineupElement(cell,'span','',metric.querySelector('span').textContent);
      const delta=lineupElement(cell,'strong'),baseline=lineupElement(cell,'small');
      cells.set(key,{cell,delta,baseline});
    }
  }
  return cells;
}

const liveComparisonPanels=[
  {key:'last',root:$('lastSetupComparison')},
  {key:'best',root:$('bestHuntComparison')}
];
let liveReferenceRequest=null;
function showLiveComparisons(readings,hunt){
  const party=livePartyReference(hunt);
  const waiting=!(hunt.elapsed>0)?'Waiting for this hunt to start.':
    isPalaceRun(hunt)?'Tiger Palace hunts are excluded from comparisons.':'';
  const key=JSON.stringify([huntId,started,party,hideOverkill]);
  if(!waiting&&liveReferenceRequest?.key!==key){
    const request={key};
    liveReferenceRequest=request;
    readLiveReferences(party,huntId,started).then(result=>{request.result=result},()=>{
      request.error='Could not read the hunt archive. Reopen the comparison to retry.';
    }).finally(()=>{if(liveReferenceRequest===request)draw(true)});
  }
  for(const panel of liveComparisonPanels){
    if(!panel.root.open)continue;
    const grid=panel.root.querySelector('.meterGroups'),note=panel.root.querySelector('.comparisonSource');
    const ref=liveReferenceRequest?.result?.[panel.key];
    let status=waiting||liveReferenceRequest?.error;
    if(!status&&!liveReferenceRequest?.result)status='Reading completed hunts…';
    if(!status&&!ref)status=panel.key==='best'?'No completed hunt with recorded Total DPS and 10 minutes of confirmed Sentry time.':
      !party.gear.length&&!party.control?'Waiting for the current party setup.':'No earlier completed hunt with a confirmed different setup.';
    grid.hidden=!!status;
    const partySlot=panel.root.querySelector('.comparisonParty');
    if(status){
      setText(note,status);
      if(panel.reference){partySlot.replaceChildren();panel.reference=null}
      continue;
    }
    if(panel.reference!==ref){
      partySlot.replaceChildren();
      renderHuntParty(partySlot,ref,liveReferenceRequest.result.profiles,undefined,{compact:true});
      panel.reference=ref;
    }
    const source=[huntDateFormat.format(ref.ended),ref.cave].filter(Boolean).join(' · ');
    const reason=panel.key==='best'?'Highest Total DPS with 10+ minutes in Sentry Rooms':'Most recent completed hunt with a different setup';
    setText(note,reason+' · '+source+'. XP bar estimates use your current bar at each pace. Capture time shows duration only.');
    panel.cells??=createComparisonCells(grid);
    const reference=referenceReadings(ref,hunt.xpBar);
    for(const [key,{cell,delta,baseline}] of panel.cells){
      const current=readings[key],prior=reference[key];
      const {text,tone}=liveDifference(key,current,prior);
      setText(delta,text);
      if(delta.dataset.tone!==tone)delta.dataset.tone=tone;
      const priorText=comparisonReading(key,prior);
      setText(baseline,'vs '+priorText);
      cell.title='This hunt '+comparisonReading(key,current)+' · Reference '+priorText+' · Difference '+text;
    }
  }
}

for(const {root} of liveComparisonPanels){
  root.addEventListener('toggle',()=>{
    if(!root.open)return;
    if(liveReferenceRequest?.error)liveReferenceRequest=null;
    draw(true);
  });
}
const liveComparisonUpdates=new BroadcastChannel(partyCheckpointChannel);
liveComparisonUpdates.onmessage=({data})=>{
  if(!data?.finished&&(!data?.changedHunts?.length||Object.hasOwn(data,'liveHunt')))return;
  liveReferenceRequest=null;
  if(liveComparisonPanels.some(panel=>panel.root.open))draw(true);
};
