// A hunt can supply model evidence even when its duration is below the recap minimum.
let checkRequest=0,checkSelection=0,recentChecks=[];
const checkPicker=$('simCheckedHunt'),checkOutput=$('simCheckReadout');
async function showSelectedCheck(){
  const selected=++checkSelection;
  checkOutput.replaceChildren();const entry=recentChecks.find(r=>r.id===checkPicker.value);
  if(entry){
    if(entry.sentryPct===undefined){
      const {report}=await readHuntMeasures(entry.id);
      entry.sentryPct=sentryPercent(report.sentryMs,report.duration);
      if(selected!==checkSelection)return;
    }
    const summary=document.createElement('p');
    summary.textContent='Sentry time '+formatSentryPercent(entry.sentryPct);
    const check=hideOverkill?await reviewSimHunt(entry.id):entry.check;
    if(selected!==checkSelection)return;
    checkOutput.append(summary);renderSimCheck(checkOutput,check);
  }
  else checkOutput.textContent='Completed hunts appear here after their simulator checks are saved.';
}
async function loadRecentChecks(){
  if(!$('simChecks').open||$('simulator').hidden)return;
  const token=++checkRequest,entries=[];
  await scanArchive('reviews',null,row=>{
    const r=row.report;
    if(!r?.completed||r.excluded||r.simCheck?.version!==simReviewVersion)return;
    entries.push({id:row.id,end:r.ended,cave:r.caves?.join(', ')||'Unknown cave',sentryPct:r.schema>=10?sentryPercent(r.sentryMs,r.duration):undefined,check:r.simCheck});
    entries.sort((a,b)=>b.end-a.end||a.id.localeCompare(b.id));if(entries.length>12)entries.pop();
  });
  if(token!==checkRequest)return;
  const old=checkPicker.value;recentChecks=entries;
  checkPicker.replaceChildren(...entries.map(r=>new Option(r.cave+' · '+new Date(r.end).toLocaleString(),r.id)));
  if(entries.some(r=>r.id===old))checkPicker.value=old;
  checkPicker.disabled=!entries.length;await showSelectedCheck();
}
checkPicker.onchange=()=>showSelectedCheck().catch(err=>{checkOutput.textContent='Could not read this hunt. '+err.message});
function refreshSimChecks(){loadRecentChecks().catch(err=>{checkOutput.textContent='Could not read model checks. '+err.message})}
$('simChecks').addEventListener('toggle',refreshSimChecks);
$('refresh').addEventListener('click',refreshSimChecks);
window.addEventListener('hashchange',refreshSimChecks);
const simCheckUpdates=new BroadcastChannel('idletk-hunt-reviews');
simCheckUpdates.onmessage=refreshSimChecks;
