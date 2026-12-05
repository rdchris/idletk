const overviewRecordsByBasis=new Map();
const overviewArchiveEvents=new BroadcastChannel(partyCheckpointChannel);
overviewArchiveEvents.onmessage=({data})=>{
  if(data?.finished||(data?.changedHunts?.length&&!Object.hasOwn(data,'liveHunt'))){
    overviewRecordsByBasis.clear();
    draw(true);
  }
};

async function readOverviewRecords(effective){
  const best={}, caveSamples=new Map();
  await visitHuntSummaries((hunt,segments)=>{
    if(!hunt.complete||hunt.excluded||!(hunt.ms>0))return;
    const cave=summaryComparisonCave(hunt,segments);
    if(cave&&!caveSamples.has(cave))caveSamples.set(cave,{});
    const samples=caveSamples.get(cave);
    // Use the full capture clock shown on the live cards, including time at the XP cap.
    const readings={
      totalDps:hunt.standardDps,dps:hunt.sentryDps,
      xpPerHour:killXpPerHour(huntExperience(segments.values()),hunt.ms),
      xpPerHourWithoutCharms:killXpPerHour(huntExperience(segments.values(),true),hunt.ms),
      elapsed:hunt.ms,sentryShare:hunt.sentryPct
    };
    for(const [key,value] of Object.entries(readings)){
      if(!Number.isFinite(value))continue;
      if(value>(best[key]??-Infinity))best[key]=value;
      if(samples)(samples[key]??=[]).push(value);
    }
  },true,{effective,includeExcluded:false});
  const caveMedians=new Map();
  for(const [cave,samples] of caveSamples){
    caveMedians.set(cave,Object.fromEntries(Object.entries(samples).map(([key,values])=>[key,median(values)])));
  }
  return {best,caveMedians};
}

const overviewTimeReadings=new Set(['elapsed','xpRemaining','xpFullTime']);
function overviewRecordValue(key,value){
  if(!Number.isFinite(value))return '—';
  if(key==='sentryShare')return formatSentryPercent(value);
  if(key==='xpRemaining'&&value===0)return 'Full';
  return overviewTimeReadings.has(key)?duration(value):displayValue(value);
}

function overviewRecordComparison(key,current,best){
  if(!Number.isFinite(current)||!Number.isFinite(best)||(key==='xpRemaining'&&current===0))return {text:''};
  if(overviewTimeReadings.has(key)){
    const difference=Math.floor(current/1000)-Math.floor(best/1000);
    if(!difference)return {text:'Matches best'};
    const positive=difference>0;
    const direction=key==='elapsed'?(positive?'longer':'shorter'):(positive?'slower':'faster');
    return {text:duration(Math.abs(difference)*1000)+' '+direction,surpassed:direction==='longer'||direction==='faster'};
  }
  if(current===best)return {text:'Matches best'};
  const difference=Math.abs(current-best),surpassed=current>best;
  const gap=key==='sentryShare'?difference:best>0?100*difference/best:null;
  const formatted=gap===null?displayValue(difference):
    (gap<0.05?'<0.1':Number(gap.toFixed(1)))+(key==='sentryShare'?' pp':'%');
  return {text:formatted+(surpassed?' higher':' lower'),surpassed};
}

function renderOverviewRecords(current,xpBar,effective,cave){
  const rows=document.querySelectorAll('#meterMetrics > :not([data-simple],[data-panel-minimized]) [data-overview-record], #damagePanel:not([data-panel-minimized]) [data-overview-record]');
  if(!rows.length)return;
  if(!overviewRecordsByBasis.has(effective)){
    const entry={};
    overviewRecordsByBasis.set(effective,entry);
    readOverviewRecords(effective).then(records=>{
      entry.records=records;
    },()=>{
      entry.failed=true;
    }).then(()=>{
      if(overviewRecordsByBasis.get(effective)===entry)draw(true);
    });
  }
  const {records,failed}=overviewRecordsByBasis.get(effective);
  const best={...records?.best}, typical={...records?.caveMedians.get(cave)};
  if(best.xpPerHour>0)Object.assign(best,meterBarEstimates(xpBar,best.xpPerHour));
  if(typical.xpPerHour>0)Object.assign(typical,meterBarEstimates(xpBar,typical.xpPerHour));
  const archiveStatus=failed?'Could not read hunt archive':records?'No comparable archived reading':'Reading hunt archive';
  for(const row of rows){
    const key=row.dataset.overviewRecord,isMedian=row.hasAttribute('data-cave-median');
    const value=(isMedian?typical:best)[key];
    const [record,delta]=row.lastElementChild.children;
    setText(record,overviewRecordValue(key,value));
    const title=Number.isFinite(value)?(isMedian?'Median of completed hunts in '+cave:'Best from completed hunts in your archive'):
      isMedian&&!cave?'Cave unavailable':archiveStatus;
    if(record.title!==title)record.title=title;
    if(isMedian)continue;
    const comparison=overviewRecordComparison(key,current[key],value);
    setText(delta,comparison.text);
    delta.toggleAttribute('data-surpassed',Boolean(comparison.surpassed));
    if(key==='totalDps'||key==='dps'){
      const live=document.getElementById(key);
      for(const element of [delta,live]){
        element.toggleAttribute('data-ahead',comparison.surpassed===true);
        element.toggleAttribute('data-behind',key==='dps'&&comparison.surpassed===false);
      }
      if(comparison.text)live.title=current[key].toLocaleString()+' · '+comparison.text+' vs. all-time best';
    }
  }
}
