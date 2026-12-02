async function readBestHunt(id,effective){
  let best=null;
  const now=Date.now();
  await visitHuntSummaries(h=>{
    if(!h.complete||h.excluded||h.id===id||!(h.ended>0)||h.ended>now)return;
    if(meetsPartyRankMinimum(h.confirmedSentryMs)&&Number.isFinite(h.standardDps)&&
      (!best||h.standardDps>best.standardDps||(h.standardDps===best.standardDps&&newestHunt(h,best)<0)))best=h;
  },true,{includeExcluded:false,effective});
  if(!best)return null;
  const hunt={...best,members:rankedHuntRoster(best)};
  const profiles=new Map();
  await loadLineupProfiles([hunt.members],profiles).catch(()=>{});
  return {hunt,profiles};
}

async function readSetupHunts(group,effective){
  const hunts=new Map();
  await visitHuntSummaries(hunt=>{if(hunt.complete&&!hunt.excluded)hunts.set(hunt.id,hunt)},true,{
    includeExcluded:false,effective,ids:group.samples.map(sample=>sample.id)
  });
  return hunts;
}

function meanSetupReadings(group,hunts,bar){
  const readings=group.samples.map(sample=>{
    const hunt=hunts.get(sample.id);
    return hunt?referenceReadings(hunt,bar):null;
  });
  return Object.fromEntries(Object.keys(referenceReadings({},bar)).map(key=>{
    const values=readings.map(reading=>reading?.[key]);
    return [key,values.every(Number.isFinite)?values.reduce((sum,value)=>sum+value,0)/values.length:null];
  }));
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
    const heading=$(source.getAttribute('aria-labelledby'));
    lineupElement(group,'h3','',heading.textContent);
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

const rollingSetupPanel=$('rollingSetupComparison'),bestHuntPanel=$('bestHuntComparison');
let setupIndex=null, setupRequest=null, bestRequest=null;

function renderComparisonReadings(panel,readings,reference,label){
  const grid=panel.querySelector('.meterGroups');
  grid.hidden=!reference;
  if(!reference)return;
  panel.comparisonCells??=createComparisonCells(grid);
  for(const [key,{cell,delta,baseline}] of panel.comparisonCells){
    const current=readings[key],prior=reference[key];
    const {text,tone}=liveDifference(key,current,prior);
    const priorText=comparisonReading(key,prior);
    const showAverage=panel===rollingSetupPanel;
    setText(delta,showAverage?priorText:text);
    const change=showAverage?baseline:delta;
    if(change.dataset.tone!==tone)change.dataset.tone=tone;
    setText(baseline,showAverage?'Live Δ '+text:label+' '+priorText);
    cell.title='This hunt '+comparisonReading(key,current)+' · '+label+' '+priorText+' · Difference '+text;
  }
}

function showRollingSetup(readings,bar,waiting){
  const badge=$('matchingHunts');
  const trial=liveTrial?.id===huntId?liveTrial:null;
  const setup=trial?.current;
  const key=JSON.stringify([setup?.key,hideOverkill]);
  let status=waiting||(!setup?'Waiting for a verified setup.':'');
  if(!status&&setupRequest?.key!==key){
    const effective=hideOverkill, request={key};
    setupRequest=request;
    const index=setupIndex??=readRollingLoadouts(false);
    index.then(async groups=>{
      if(setupRequest!==request)return;
      request.group=groups.get(setup.key)??null;
      if(request.group)request.hunts=await readSetupHunts(request.group,effective);
    }).catch(()=>{
      request.error=true;
      if(setupIndex===index)setupIndex=null;
    }).finally(()=>{if(setupRequest===request)draw(true)});
  }
  const request=!status?setupRequest:null;
  const group=request?.group;
  badge.hidden=group===undefined;
  if(!badge.hidden){
    const count=group?.matches??0,tone=loadoutSampleTone(group);
    setText(badge,count.toLocaleString()+(count===1?' matching hunt':' matching hunts'));
    badge.dataset.tone=tone;
    badge.title=tone==='low'?'Fewer than five completed hunts':tone==='fresh'?'Latest five hunts finished within 24 hours':
      count===loadoutWindow?'Five completed hunts':'At least one of the latest five hunts is over 24 hours old';
  }
  if(!rollingSetupPanel.open)return;
  let average=null;
  if(!status){
    if(request.error)status='Could not read the hunt archive. Reopen the comparison to retry.';
    else if(group===null)status='No completed hunts with this exact setup in '+setup.cave+'.';
    else if(!request.hunts)status='Reading completed hunts…';
    else{
      const count=group.samples.length;
      status='Average of '+(count===1?'the latest matching hunt':'the latest '+count+' matching hunts')+' in '+group.cave+'. Each hunt counts equally.';
      average=meanSetupReadings(group,request.hunts,bar);
    }
  }
  if(setup&&trial.mixed)status+=' This hunt has used multiple setups.';
  setText(rollingSetupPanel.querySelector('.comparisonSource'),status);
  renderComparisonReadings(rollingSetupPanel,trial?.mixed?{}:readings,average,'Avg');
}

function showBestHunt(readings,bar,waiting){
  if(!bestHuntPanel.open)return;
  const key=JSON.stringify([huntId,hideOverkill]);
  if(!waiting&&bestRequest?.key!==key){
    const request={key};
    bestRequest=request;
    readBestHunt(huntId,hideOverkill).then(result=>{request.result=result},()=>{request.error=true})
      .finally(()=>{if(bestRequest===request)draw(true)});
  }
  const result=!waiting?bestRequest.result:null, note=bestHuntPanel.querySelector('.comparisonSource');
  const party=bestHuntPanel.querySelector('.comparisonParty');
  if(bestHuntPanel.rendered!==result){
    bestHuntPanel.rendered=result;party.replaceChildren();
    if(result)renderHuntParty(party,result.hunt,result.profiles,undefined,{compact:true});
  }
  let status=waiting;
  if(!status){
    if(bestRequest.error)status='Could not read the hunt archive. Reopen the comparison to retry.';
    else if(result===undefined)status='Reading completed hunts…';
    else if(!result)status='No completed hunt with recorded Total DPS and 10 minutes of confirmed Sentry time.';
    else{
      const {ended,cave}=result.hunt;
      const source=[huntDateFormat.format(ended),cave].filter(Boolean).join(' · ');
      status='Highest Total DPS with 10+ minutes in Sentry Rooms · '+source+
        '. XP bar estimates use your current bar at each pace. Capture time shows duration only.';
    }
  }
  setText(note,status);
  renderComparisonReadings(bestHuntPanel,readings,result?referenceReadings(result.hunt,bar):null,'Best');
}

function showLiveComparisons(readings,hunt){
  const waiting=!(hunt.elapsed>0)?'Waiting for this hunt to start.':
    isPalaceRun(hunt)?'Tiger Palace hunts are excluded from comparisons.':'';
  if(!rollingSetupPanel.parentElement.hasAttribute('data-panel-minimized')){
    showRollingSetup(readings,hunt.xpBar,ready&&activeCave?waiting:'Waiting for an active hunt.');
  }
  if(!bestHuntPanel.parentElement.hasAttribute('data-panel-minimized'))showBestHunt(readings,hunt.xpBar,waiting);
}

rollingSetupPanel.addEventListener('toggle',()=>{
  if(!rollingSetupPanel.open)return;
  if(setupRequest?.error)setupRequest=null;
  draw(true);
});
bestHuntPanel.addEventListener('toggle',()=>{
  if(!bestHuntPanel.open)return;
  if(bestRequest?.error)bestRequest=null;
  draw(true);
});
const liveComparisonUpdates=new BroadcastChannel(partyCheckpointChannel);
liveComparisonUpdates.onmessage=({data})=>{
  if(!data?.finished&&(!data?.changedHunts?.length||Object.hasOwn(data,'liveHunt')))return;
  setupIndex=null;setupRequest=null;bestRequest=null;
  draw(true);
};
