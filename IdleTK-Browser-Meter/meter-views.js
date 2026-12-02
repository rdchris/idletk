function redrawMeterPreferences(){
  updated=true;draw(true);
}
const portraitPreference='ledger-party-portraits',portraitOption=$('showPortraits');
function syncPortraitPreference(){
  portraitOption.checked=localStorage.getItem(portraitPreference)!=='false';
  document.body.classList.toggle('hidePortraits',!portraitOption.checked);
}
portraitOption.addEventListener('change',()=>{
  localStorage.setItem(portraitPreference,String(portraitOption.checked));
  syncPortraitPreference();redrawMeterPreferences();
});
syncPortraitPreference();
window.addEventListener('storage',event=>{
  if(event.key===portraitPreference||event.key===null){
    syncPortraitPreference();redrawMeterPreferences();
  }
});
bindSupplyThresholds(thresholds=>{
  supplyThresholds=thresholds;redrawMeterPreferences();
});
bindOverkillSwitch($('meterOverkillToggle'),redrawMeterPreferences);

const archiveFrame=$('archiveView');
const libraryBar=document.querySelector('.libraryBar');
const archiveRefresh=$('archiveRefresh');
const skip=document.querySelector('.skip');
archiveFrame.addEventListener('load',()=>{
  archiveRefresh.disabled=!archiveFrame.contentDocument?.getElementById('refresh');
});
archiveRefresh.onclick=()=>archiveFrame.contentDocument?.getElementById('refresh')?.click();
function focusArchive(){
  // Focus the inner skip target after a first visit has loaded the archive.
  if(!archiveFrame.hidden)archiveFrame.contentDocument?.getElementById('main')?.focus();
}
skip.addEventListener('click',event=>{
  event.preventDefault();
  if(archiveFrame.hidden)$('main').focus();
  else if(archiveFrame.contentDocument?.getElementById('main'))focusArchive();
  else archiveFrame.addEventListener('load',focusArchive,{once:true});
});
$('idleArchive').addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  selectView('history');
  if(archiveFrame.contentDocument?.getElementById('main'))focusArchive();
  else archiveFrame.addEventListener('load',focusArchive,{once:true});
});
const meterNavigation=createLedgerNavigation(libraryBar,{meter:true,openView:selectView});
const minimizedPreference='ledger-minimized-panels',minimizedRow=$('minimizedPanels');
let minimizedPanels=new Set();
const panelControls=[...document.querySelectorAll('[data-dashboard-panel]')].map(panel=>{
  const label=panel.dataset.dashboardPanel, header=panel.querySelector('.combatBar')||panel;
  const minimize=document.createElement('button'),restore=document.createElement('button');
  minimize.type=restore.type='button';
  minimize.className='dashboardMinimize';
  minimize.textContent='−';
  const restoreLabel=document.createElement('span');
  restoreLabel.textContent=panel.dataset.restoreLabel||label;
  restore.dataset.compactLabel=panel.dataset.compactLabel||restoreLabel.textContent;
  restore.append(restoreLabel);
  for(const [button,action,expanded] of [[minimize,'Minimize','true'],[restore,'Restore','false']]){
    button.title=action+' '+label;
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-controls',panel.id);
    button.setAttribute('aria-expanded',expanded);
  }
  header.append(minimize);
  minimizedRow.append(restore);
  minimize.onclick=()=>setDashboardPanelMinimized(panel.id,true,restore);
  restore.onclick=()=>setDashboardPanelMinimized(panel.id,false,minimize);
  return {panel,restore};
});
function readMinimizedPanels(){
  try{
    const saved=JSON.parse(localStorage.getItem(minimizedPreference));
    minimizedPanels=new Set(Array.isArray(saved)?saved:[]);
  }catch{}
}
function fitMinimizedRow(){
  if(minimizedRow.hidden)return;
  minimizedRow.removeAttribute('data-compact');
  minimizedRow.toggleAttribute('data-compact',minimizedRow.scrollWidth>minimizedRow.clientWidth);
}
function updateDashboardPanels(){
  let hasMinimized=false;
  for(const {panel,restore} of panelControls){
    const minimized=minimizedPanels.has(panel.id);
    panel.toggleAttribute('data-panel-minimized',minimized);
    restore.hidden=!minimized;
    hasMinimized||=minimized;
  }
  minimizedRow.hidden=$('liveView').hidden||!hasMinimized;
  fitMinimizedRow();
}
function setDashboardPanelMinimized(id,minimized,focus){
  readMinimizedPanels();
  if(minimized)minimizedPanels.add(id);else minimizedPanels.delete(id);
  try{localStorage.setItem(minimizedPreference,JSON.stringify([...minimizedPanels]))}catch{}
  updateDashboardPanels();
  renderTimers();
  draw(true);
  focus.focus();
}
window.addEventListener('storage',event=>{
  if(event.key!==minimizedPreference&&event.key!==null)return;
  readMinimizedPanels();
  updateDashboardPanels();
  renderTimers();
  draw(true);
});
readMinimizedPanels();
updateDashboardPanels();
new ResizeObserver(([entry])=>{
  $('liveView').style.setProperty('--ledger-nav-height',entry.borderBoxSize[0].blockSize+'px');
  fitMinimizedRow();
}).observe(libraryBar);
new ResizeObserver(()=>draw(true)).observe($('partyPie'));

function markView(view,board){
  const screen=new URL(location.href);
  if(view!=='leaderboard'||board==='')screen.searchParams.delete('board');
  if(view==='leaderboard'&&board==='power')screen.searchParams.set('board','power');
  if((screen.searchParams.get('view')||'live')!==view || screen.href!==location.href){
    if(view==='live')screen.searchParams.delete('view');
    else screen.searchParams.set('view',view);
    history.replaceState(history.state,'',screen);
  }
  $('meterOverkill').hidden=!viewUsesDamage(screen.searchParams.get('board')==='power'?'power-board':view);
  meterNavigation.mark(view);
}
function setArchiveRoute(hash){
  const frame=archiveFrame.contentWindow;
  if(typeof frame.navigateArchiveView==='function')frame.navigateArchiveView(hash.slice(1));
  else archiveFrame.src='archive.html'+hash;
}
function selectView(view,huntId){
  if(!meterNavigation.views.has(view))return;
  const live=view==='live';
  $('liveView').hidden=!live;
  $('dashboardTools').hidden=!live;
  updateDashboardPanels();
  archiveFrame.hidden=live;
  archiveRefresh.hidden=live;
  skip.href=live?'#main':'#archiveView';
  skip.textContent=live?'Skip to dashboard':'Skip to current page';
  markView(view);
  if(live){updated=true;draw(true);window.scrollTo(0,0);return}
  if(view==='history'&&huntId){
    const hash='#history/hunt/'+encodeURIComponent(huntId),frame=archiveFrame.contentWindow;
    if(frame.location.hash===hash)frame.openArchivedHunt(huntId).catch(frame.fail);
    else setArchiveRoute(hash);
    return;
  }
  const power=view==='leaderboard'&&new URL(location.href).searchParams.get('board')==='power';
  const hash='#'+view+(power?'/power':view==='recent-hunts'&&huntId?'/'+encodeURIComponent(huntId):'');
  const current=archiveFrame.contentWindow.location.hash;
  const exact=view==='recent-hunts'||current.startsWith('#history/hunt/');
  if(exact?current!==hash:current.split('/')[0]!=='#'+view)setArchiveRoute(hash);
}
function showCompletedHunt(id){
  if(!$('liveView').hidden||meterNavigation.current==='recent-hunts'){
    selectView('recent-hunts',id);
    window.scrollTo(0,0);
  }
}
window.addEventListener('message',event=>{
  if(event.source!==archiveFrame.contentWindow||event.origin!==location.origin||archiveFrame.hidden)return;
  if(event.data?.type==='archive-view'&&meterNavigation.views.has(event.data.view))markView(event.data.view,event.data.board);
});

function updateHuntClock(){
  renderTimers();
  if(ready&&activeCave==='')status('Connected · waiting for the next cave');
  else if(ready&&context)status('Live · '+caveLabel(context,currentCaveTitle(),roomNames.get(context.split('|')[0])));
  const clock=$('huntClock');
  const running=Boolean(ready&&activeCave);
  clock.parentElement.hidden=!running;
  const reading=running?duration(elapsed()):'—';
  if(clock.textContent!==reading)clock.textContent=reading;
}
setInterval(updateHuntClock,1000);
updateHuntClock();

// The embedded simulator reads this only while its live cast details are visible.
function simulatorLiveCasts(){
  const ms=elapsed();
  return {actors:hideOverkill?new Map([...huntAnalysis].map(([name,s])=>[name,effectiveStats(s)])):huntAnalysis,ms,sentryMs:liveSentryMs(ms),hunt:huntId,revision,effective:hideOverkill};
}

const restoredView=new URL(location.href).searchParams.get('view');
const previousSimulatorTools={buffs:'buffs','compare-builds':'builds',explorer:'explorer',characters:'characters'};
if(Object.hasOwn(previousSimulatorTools,restoredView)){
  selectView('simulator');setArchiveRoute('#simulator/'+previousSimulatorTools[restoredView]);
}else if(restoredView==='power-board'){
  markView('leaderboard','power');selectView('leaderboard');
}else if(restoredView==='options')selectView('history');
else if(meterNavigation.views.has(restoredView))selectView(restoredView);
