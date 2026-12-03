function redrawMeterPreferences(){
  updated=true;draw(true);
}

function bindWidgetPreference(id,key,initial,apply){
  const input=$(id),checkbox=input.type==='checkbox';
  function sync(){
    const saved=localStorage.getItem(key);
    if(checkbox)input.checked=saved===null?initial:saved==='true';
    else input.value=saved&&[...input.options].some(option=>option.value===saved)?saved:initial;
    apply?.(checkbox?input.checked:input.value);
  }
  input.addEventListener('change',()=>{
    localStorage.setItem(key,checkbox?String(input.checked):input.value);
    sync();
    redrawMeterPreferences();
  });
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    sync();
    redrawMeterPreferences();
  });
  sync();
}
bindWidgetPreference('showPortraits','ledger-party-portraits',true,
  show=>document.body.classList.toggle('hidePortraits',!show));
bindWidgetPreference('showHuntingPreview','ledger-hunting-preview',true,
  show=>$('crafterTimers').toggleAttribute('data-hide-preview',!show));
bindWidgetPreference('xpRateDisplay','ledger-xp-rate-display','both',value=>$('xpRatePanel').dataset.metricDisplay=value);
bindWidgetPreference('xpBarDisplay','ledger-xp-bar-display','both',value=>$('xpBarPanel').dataset.metricDisplay=value);
bindWidgetPreference('rosterUnit','ledger-roster-unit','dps');
const refreshSupplyThresholdFields=bindSupplyThresholds(thresholds=>{
  supplyThresholds=thresholds;redrawMeterPreferences();
});

const widgetSettingsDialog=$('widgetSettings'),widgetOverkillToggle=$('widgetOverkillToggle');
const widgetOverkillState=widgetOverkillToggle.labels[0].querySelector('.overkillState');
const widgetOptionGroups=new Map([...widgetSettingsDialog.querySelectorAll('[data-settings-for]')]
  .map(group=>[group.dataset.settingsFor,group]));
const widgetDamageKeys=new Map(),widgetDamageModes=new Map();
let configuredWidget='';
function widgetExcludesOverkill(id){
  return widgetDamageModes.get(id)===true;
}
const globalOverkillToggle=$('globalOverkillToggle');
function syncGlobalOverkill(){
  const mixed=[...widgetDamageModes.values()].some(mode=>mode!==hideOverkill);
  globalOverkillToggle.checked=!hideOverkill;
  globalOverkillToggle.indeterminate=mixed;
  globalOverkillToggle.labels[0].querySelector('.overkillState').textContent=mixed?'Mixed':hideOverkill?'Off':'On';
}
function applyGlobalOverkill(effective){
  hideOverkill=effective;
  for(const [id,key] of widgetDamageKeys){
    localStorage.setItem(key,String(effective));
    widgetDamageModes.set(id,effective);
  }
  syncWidgetOverkill();
  redrawMeterPreferences();
}
globalOverkillToggle.addEventListener('change',()=>{
  const effective=!globalOverkillToggle.checked;
  localStorage.setItem(overkillPreference,String(effective));
  applyGlobalOverkill(effective);
});
function syncWidgetOverkill(){
  syncGlobalOverkill();
  widgetOverkillToggle.checked=!widgetExcludesOverkill(configuredWidget);
  widgetOverkillState.textContent=widgetOverkillToggle.checked?'On':'Off';
}
widgetOverkillToggle.addEventListener('change',()=>{
  const key=widgetDamageKeys.get(configuredWidget);
  if(!key)return;
  const effective=!widgetOverkillToggle.checked;
  localStorage.setItem(key,String(effective));
  widgetDamageModes.set(configuredWidget,effective);
  syncWidgetOverkill();
  redrawMeterPreferences();
});
window.addEventListener('storage',event=>{
  let changed=false;
  for(const [id,key] of widgetDamageKeys){
    if(event.key!==key&&event.key!==null)continue;
    widgetDamageModes.set(id,localStorage.getItem(key)==='true');
    changed=true;
  }
  if(changed){syncWidgetOverkill();redrawMeterPreferences()}
});
function widgetConfigureButton(panel,label){
  const usesDamage=panel.hasAttribute('data-widget-damage'),id=panel.id;
  if(usesDamage){
    const key='ledger-widget-hide-overkill-'+id;
    widgetDamageKeys.set(id,key);
    // Use the existing meter mode as the starting value for each new widget preference.
    if(localStorage.getItem(key)===null)localStorage.setItem(key,String(hideOverkill));
    widgetDamageModes.set(id,localStorage.getItem(key)==='true');
  }
  if(!usesDamage&&!widgetOptionGroups.has(id))return null;
  panel.setAttribute('data-widget-settings','');
  const button=document.createElement('button');
  button.type='button';button.className='dashboardConfigure';
  button.title='Configure '+label;
  button.setAttribute('aria-label',button.title);
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-controls',widgetSettingsDialog.id);
  button.textContent='⚙';
  button.onclick=()=>{
    configuredWidget=id;
    setText($('widgetSettingsTitle'),label+' settings');
    $('widgetDamageOptions').hidden=!usesDamage;
    for(const [widget,group] of widgetOptionGroups)group.hidden=widget!==id;
    if(id==='consumablesPanel')refreshSupplyThresholdFields();
    syncWidgetOverkill();
    widgetSettingsDialog.showModal();
  };
  return button;
}

const archiveFrame=$('archiveView');
const libraryBar=document.querySelector('.libraryBar');
const meterToolbar=libraryBar.parentElement;
const archiveRefresh=$('archiveRefresh');
const skip=document.querySelector('.skip');
archiveFrame.addEventListener('load',()=>{
  archiveRefresh.disabled=archiveFrame.hidden||!archiveFrame.contentDocument?.getElementById('refresh');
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
const meterNavigation=createLedgerNavigation(libraryBar,{
  meter:true,openView:selectView,actions:document.querySelector('.meterActionButtons')
});
const minimizedPreference='ledger-minimized-panels',minimizedRow=$('minimizedPanels');
let minimizedPanels=new Set();
function simpleViewButton(panel,label){
  const mode=document.createElement('button'),key='ledger-simple-'+panel.id;
  const details=panel.querySelector(':scope > details');
  mode.type='button';mode.className='panelViewMode';
  if(details){
    mode.setAttribute('aria-controls',details.id);
    if(localStorage.getItem(key)==='false')details.open=true;
  }else if(panel.id==='crafterTimers')mode.setAttribute('aria-controls','detailedTimers');
  function syncMode(){
    const saved=localStorage.getItem(key);
    const simple=saved===null?panel.hasAttribute('data-default-simple'):saved==='true';
    const wasSimple=panel.hasAttribute('data-simple');
    panel.toggleAttribute('data-simple',simple);
    if(details&&wasSimple&&!simple)details.open=true;
    updateViewModeButton(mode,label,simple);
  }
  mode.onclick=()=>{
    localStorage.setItem(key,String(!panel.hasAttribute('data-simple')));
    syncMode();
    redrawMeterPreferences();
  };
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    syncMode();
    redrawMeterPreferences();
  });
  syncMode();
  return mode;
}
const huntMode=simpleViewButton($('huntDashboard'),'Hunt Overview');
huntMode.setAttribute('aria-controls','simpleHuntReadings meterMetrics');
$('huntViewControl').append(huntMode);
syncCombatView();
window.addEventListener('storage',event=>{
  if(event.key===combatModePreference||event.key===null)syncCombatView();
  if(event.key===combatModePreference||event.key?.startsWith('ledger-tracked-')||event.key===null)redrawMeterPreferences();
});
const panelControls=[...document.querySelectorAll('[data-dashboard-panel]')].map(panel=>{
  const label=panel.dataset.dashboardPanel;
  const header=panel.querySelector(':scope > .dashboardSectionHeader, .combatBar')||panel;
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
  const actions=header.querySelector(':scope > .dashboardPanelActions')||document.createElement('div');
  actions.className='dashboardPanelActions';
  if(panel.querySelector('.simpleReading')){
    actions.append(simpleViewButton(panel,label));
  }
  const configure=widgetConfigureButton(panel,label);
  if(configure)actions.append(configure);
  actions.append(minimize);
  if(!actions.parentElement)header.append(actions);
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
  if(!minimized&&$('meterMetrics').contains($(id))&&$('huntDashboard').hasAttribute('data-simple'))huntMode.click();
  else draw(true);
  focus.focus();
}
window.addEventListener('storage',event=>{
  if(event.key!==minimizedPreference&&event.key!==null)return;
  readMinimizedPanels();
  updateDashboardPanels();
  renderTimers();
  draw(true);
});
syncGlobalOverkill();
readMinimizedPanels();
updateDashboardPanels();
new ResizeObserver(([entry])=>{
  $('liveView').style.setProperty('--ledger-nav-height',entry.borderBoxSize[0].blockSize+'px');
  fitMinimizedRow();
}).observe(meterToolbar);
window.addEventListener('storage',event=>{
  if(event.key!==overkillPreference && event.key!==null)return;
  applyGlobalOverkill(localStorage.getItem(overkillPreference)==='true');
});
new ResizeObserver(()=>draw(true)).observe($('partyPie'));

function markView(view){
  const screen=new URL(location.href);
  screen.searchParams.delete('board');
  if((screen.searchParams.get('view')||'live')!==view || screen.href!==location.href){
    if(view==='live')screen.searchParams.delete('view');
    else screen.searchParams.set('view',view);
    history.replaceState(history.state,'',screen);
  }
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
  updateDashboardPanels();
  archiveFrame.hidden=live;
  archiveRefresh.disabled=live||!archiveFrame.contentDocument?.getElementById('refresh');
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
  const hash='#'+view+(view==='recent-hunts'&&huntId?'/'+encodeURIComponent(huntId):'');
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
  if(event.data?.type==='archive-view'&&meterNavigation.views.has(event.data.view))markView(event.data.view);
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

const restoredScreen=new URL(location.href).searchParams;
const restoredView=restoredScreen.get('view');
if(restoredView==='leaderboard'){
  const board=restoredScreen.get('board');
  selectView(board==='power'?'power-board':board==='hunts'?'hunt-leaderboard':'group-power-rankings');
}else if(restoredView==='loadout-trials'){
  selectView('group-power-rankings');
}else if(restoredView==='records'){
  selectView('recruit-power-rankings');
}else if(restoredView==='options')selectView('history');
else if(meterNavigation.views.has(restoredView))selectView(restoredView);
else draw(true);
