// Buffs use the captured cast ledger for one hunt. They never feed the proc projection.
const castPanel=$('simCastDetails'),castPicker=$('simCastHunt'),castResults=$('simCastResults');
const snapshotStore='idletk-ledger-hunts-v1';
let castSources=new Map(),castChoicesRequest=0,castResultRequest=0,castTimer=null;
let castPanelActive=false,requestedCastHunt=null,lastLiveCastVersion='';

function hasMeterCastSource(){
  return window.parent!==window&&typeof window.parent.simulatorLiveCasts==='function';
}
function openSimulatorHunt(hunt){
  requestedCastHunt='archive/'+hunt;
  location.hash='simulator/buffs';
  if(castPanelActive)loadCastSources().catch(castFailure);
  else if(!$('simulator').hidden)castPanel.open=true;
  if(castPanelActive)castPanel.scrollIntoView({block:'start'});
}
async function archivedCastChoices(){
  const choices=[];
  // Only the first record for each hunt is needed to label its menu entry.
  await transact('runs','readonly',store=>{
    const request=store.index('hunt').openCursor(null,'nextunique');
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const row=cursor.value;
      const date=row.started||row.date||0,cave=caveLabel(row.room,row.cave,row.roomName);
      choices.push({value:'archive/'+row.hunt,label:[date?new Date(date).toLocaleString():'Legacy hunt',cave].filter(Boolean).join(' · '),date});
      cursor.continue();
    };
  });
  return choices.sort((a,b)=>b.date-a.date||a.value.localeCompare(b.value));
}
async function archivedCastData(hunt){
  const actors=new Map(),segments=new Map();
  await visitRunIndex('hunt',IDBKeyRange.only(hunt),row=>{
    const segment=row.segment||(row.source==='Capture'?row.id.slice(0,-(row.actor.length+1)):hunt);
    addReportSegment(segments,segment,row);
    if(!row.stats?.buffCasts)return;
    if(!actors.has(row.actor))actors.set(row.actor,{});
    mergeStats(actors.get(row.actor),{buffCasts:row.stats.buffCasts});
  });
  return {actors,sentryMs:totalSentryMs(segments.values()),ms:[...segments.values()].reduce((ms,s)=>ms+s.ms,0)};
}
function renderCastHunt(actors,ms,sentryMs){
  renderBuffs(castResults,actors,ms);
  const note=document.createElement('p');
  note.textContent='Hunt Sentry time '+formatSentryPercent(sentryPercent(sentryMs,ms));
  castResults.prepend(note);
}
function drawCurrentCasts(force=false){
  if(document.hidden||window.frameElement?.hidden||!castPanelActive||castPicker.value!=='live')return;
  if(!force&&castResults.contains(document.activeElement))return;
  const data=window.parent.simulatorLiveCasts();
  const version=[data.hunt,data.revision,Math.floor(data.ms/1000)].join('|');
  if(!force&&version===lastLiveCastVersion)return;
  lastLiveCastVersion=version;
  renderCastHunt(data.actors,data.ms,data.sentryMs);
}
async function showCastSource(){
  clearInterval(castTimer);castTimer=null;
  const request=++castResultRequest,source=castPicker.value;
  delete castResults.dataset.page;
  castResults.replaceChildren();
  if(!castPanelActive)return;
  if(source==='live'){
    drawCurrentCasts(true);castTimer=setInterval(drawCurrentCasts,1000);return;
  }
  if(!source){castResults.textContent='Record a hunt in the meter to inspect its buff casts.';return}
  const snapshot=castSources.get(source);
  if(snapshot){renderCastHunt(Object.entries(snapshot.analysis||{}),snapshot.elapsed,snapshotSentryMs(snapshot));return}
  castResults.textContent='Loading recorded casts…';
  const data=await archivedCastData(source.slice('archive/'.length));
  if(request===castResultRequest)renderCastHunt(data.actors,data.ms,data.sentryMs);
}
async function loadCastSources(){
  const request=++castChoicesRequest;
  const archived=await archivedCastChoices();
  if(request!==castChoicesRequest||!castPanelActive)return;
  const snapshots=JSON.parse(localStorage.getItem(snapshotStore)||'[]');
  castSources=new Map(snapshots.map(s=>['snapshot/'+s.id,s]));
  const previous=requestedCastHunt??castPicker.value;
  requestedCastHunt=null;
  const choices=[];
  if(hasMeterCastSource())choices.push(new Option('Current hunt','live'));
  function group(label,entries){
    if(!entries.length)return;
    const optgroup=document.createElement('optgroup');optgroup.label=label;
    optgroup.append(...entries.map(([value,name])=>new Option(name,value)));choices.push(optgroup);
  }
  group('Named snapshots',[...castSources].map(([value,s])=>[value,s.name]));
  group('Hunt archive',archived.map(a=>[a.value,a.label]));
  castPicker.replaceChildren(...choices);
  if([...castPicker.options].some(o=>o.value===previous))castPicker.value=previous;
  castPicker.disabled=!castPicker.options.length;
  await showCastSource();
}
function castFailure(error){
  castResults.textContent='Could not load buff casts. '+error.message;
}
function syncSimulatorCasts(){
  const simulator=$('simulator');
  const active=!simulator.hidden&&(simulator.tagName!=='DETAILS'||simulator.open)&&castPanel.open;
  if(active===castPanelActive)return;
  castPanelActive=active;
  if(active){loadCastSources().catch(castFailure);return}
  ++castChoicesRequest;++castResultRequest;clearInterval(castTimer);castTimer=null;
}
castPicker.onchange=()=>showCastSource().catch(castFailure);
castPanel.addEventListener('toggle',syncSimulatorCasts);
$('simulator').addEventListener('toggle',syncSimulatorCasts);
$('refresh').addEventListener('click',()=>{if(castPanelActive)loadCastSources().catch(castFailure)});
window.addEventListener('storage',event=>{
  if(castPanelActive&&(event.key===snapshotStore||event.key===null))loadCastSources().catch(castFailure);
});
