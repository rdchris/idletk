function redrawMeterPreferences(){
  updated=true;draw(true);
}

function bindWidgetPreference(id,key,initial,apply){
  const input=$(id),checkbox=input.type==='checkbox';
  function sync(){
    const saved=localStorage.getItem(key);
    if(checkbox){
      input.checked=saved===null?initial:saved==='true';
      apply?.(input.checked);
    }else{
      const value=[...input.children].some(button=>button.value===saved)?saved:initial;
      pressChoice(input,value);
      apply?.(value);
    }
  }
  function change(value){
    localStorage.setItem(key,String(value));
    sync();
    redrawMeterPreferences();
  }
  if(checkbox)input.addEventListener('change',()=>change(input.checked));
  else bindChoiceButtons(input,change);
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
bindWidgetPreference('showCrafterBackdrops','ledger-crafter-backdrops',true,
  show=>$('crafterTimers').toggleAttribute('data-hide-crafter-backdrops',!show));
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
function syncWidgetOverkill(){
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
    const key=widgetOverkillPrefix+(panel.dataset.widgetDamage||id);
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
    if(id==='uptimePanel')renderLiveUptime(elapsed(),true);
    syncWidgetOverkill();
    widgetSettingsDialog.showModal();
  };
  return button;
}

const liveView=$('liveView'),simplifiedLive=$('simplifiedLive');
const simplifiedLivePreference='ledger-live-simplified';
function syncSimplifiedLive(){
  const enabled=localStorage.getItem(simplifiedLivePreference)==='true';
  const focusedControl=document.activeElement?.closest('#liveView .dashboardPanelActions,#minimizedPanels');
  liveView.toggleAttribute('data-simplified',enabled);
  $('editLayout').disabled=enabled;
  if(enabled)setEditing(false);
  simplifiedLive.setAttribute('aria-pressed',String(enabled));
  if(enabled&&focusedControl)simplifiedLive.focus({preventScroll:true});
}
simplifiedLive.addEventListener('click',()=>{
  localStorage.setItem(simplifiedLivePreference,String(!liveView.hasAttribute('data-simplified')));
  syncSimplifiedLive();
});
window.addEventListener('storage',event=>{
  if(event.key===simplifiedLivePreference||event.key===null)syncSimplifiedLive();
});
syncSimplifiedLive();

function setEditing(enabled){
  liveView.toggleAttribute('data-editing',enabled);
  $('layoutTools').hidden=!enabled;
  $('editLayout').setAttribute('aria-pressed',String(enabled));
  $('editLayout').textContent=enabled?'Done editing':'Edit layout';
  $('gameHeap').hidden=!enabled;
}
setEditing(false);
$('editLayout').onclick=()=>setEditing(!liveView.hasAttribute('data-editing'));
$('resetRows').onclick=()=>{
  localStorage.removeItem(dashboardRowOrderKey);
  restoreDashboardRowOrder();
};
$('startCapture').onclick=()=>{ $('connect').focus(); $('connect').click() };
$('retryCheckpoint').onclick=()=>flushJournal();

const archiveFrame=$('archiveView');
const libraryBar=document.querySelector('.libraryBar');
const meterToolbar=libraryBar.parentElement;
const skip=document.querySelector('.skip');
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
  meter:true,openView:selectView,settingsShortcut:$('settingsShortcut'),liveStatus:$('status')
});
let settingsOpenedFromLive=false;
const minimizedPreference='ledger-minimized-panels',minimizedRow=$('minimizedPanels');
let dashboardPanelPreferences=new Map();
const emptyDashboardPanels=new Set();
const huntResults=$('huntResults');
const huntResultPanels=[...huntResults.querySelectorAll('[data-hunt-result]')];
$('huntViewControl').append(bindPanelView(huntResults,'Hunt Results',{
  controls:huntResultPanels.map(panel=>panel.id).join(' '),children:huntResultPanels
}),widgetConfigureButton(huntResults,'Hunt Results'));

const huntBoxOrder=$('huntBoxOrder'),huntBoxOrderKey='ledger-hunt-result-order';
function syncHuntBoxMoves(){
  const index=huntBoxOrder.selectedIndex;
  $('huntBoxUp').disabled=index<=0;
  $('huntBoxDown').disabled=index<0||index===huntBoxOrder.length-1;
}
function restoreHuntBoxOrder(){
  const selected=huntBoxOrder.value;
  let saved;
  try{saved=JSON.parse(localStorage.getItem(huntBoxOrderKey))}catch{}
  const byId=new Map(huntResultPanels.map(panel=>[panel.id,panel]));
  const known=Array.isArray(saved)?saved.filter(id=>byId.has(id)):[];
  const ids=[...new Set([...known,...byId.keys()])];
  huntBoxOrder.replaceChildren();
  for(const id of ids){
    const panel=byId.get(id);
    $('meterMetrics').append(panel);
    huntBoxOrder.add(new Option($(panel.getAttribute('aria-labelledby')).textContent,id));
  }
  huntBoxOrder.value=byId.has(selected)?selected:ids[0];
  syncHuntBoxMoves();
}
function moveHuntBox(step){
  const ids=[...huntBoxOrder.options].map(option=>option.value);
  const index=huntBoxOrder.selectedIndex,to=index+step;
  if(index<0||to<0||to>=ids.length)return;
  [ids[index],ids[to]]=[ids[to],ids[index]];
  localStorage.setItem(huntBoxOrderKey,JSON.stringify(ids));
  restoreHuntBoxOrder();
  huntBoxOrder.focus();
}
$('huntBoxUp').onclick=()=>moveHuntBox(-1);
$('huntBoxDown').onclick=()=>moveHuntBox(1);
huntBoxOrder.addEventListener('change',syncHuntBoxMoves);
restoreHuntBoxOrder();
window.addEventListener('storage',event=>{
  if(event.key===huntBoxOrderKey||event.key===null)restoreHuntBoxOrder();
  if(event.key?.startsWith('ledger-tracked-')||event.key===null)redrawMeterPreferences();
});
bindTimerBarControls();
bindWidgetPreference('timerCharmStyle','ledger-timer-charm-style','gold',value=>$('crafterTimers').dataset.charmStyle=value);
const panelControls=[...document.querySelectorAll('[data-dashboard-panel]')].map(panel=>{
  const label=panel.dataset.dashboardPanel;
  const header=panel.querySelector(':scope > .dashboardSectionHeader')||panel;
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
  actions.append(bindPanelView(panel,label));
  const configure=widgetConfigureButton(panel,label);
  if(configure)actions.append(configure);
  actions.append(minimize);
  if(!actions.parentElement)header.append(actions);
  minimizedRow.append(restore);
  minimize.onclick=()=>setDashboardPanelMinimized(panel.id,true,restore);
  restore.onclick=()=>setDashboardPanelMinimized(panel.id,false,minimize);
  return {panel,minimize,restore,configure};
});
const dashboard=$('main'),dashboardRowSelector=':scope > [data-dashboard-row]';
const dashboardRowOrderKey='ledger-dashboard-row-order';
const defaultDashboardRows=[...dashboard.querySelectorAll(dashboardRowSelector)];
const dashboardRowsById=new Map(defaultDashboardRows.map(row=>[row.id,row]));
const dashboardRowMoves=[
  ['top','to the top','⇈'],
  ['up','up one row','↑'],
  ['down','down one row','↓'],
  ['bottom','to the bottom','⇊']
];
const dashboardMoveButtons=new Map(defaultDashboardRows.map(row=>{
  const label=$(row.getAttribute('aria-labelledby')).textContent;
  const actions=row.querySelector(':scope > .dashboardSectionHeader > .dashboardPanelActions');
  const buttons=Object.fromEntries(dashboardRowMoves.map(([move,direction,arrow])=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=arrow;
    button.className='movePanel';
    button.title='Move '+label+' '+direction;
    button.setAttribute('aria-label',button.title);
    button.onclick=()=>moveDashboardRow(row,move);
    return [move,button];
  }));
  actions.prepend(...Object.values(buttons));
  return [row,buttons];
}));
function visibleDashboardRows(rows){
  return rows.filter(row=>row.getClientRects().length);
}
function syncDashboardMoveButtons(){
  const rows=[...dashboard.querySelectorAll(dashboardRowSelector)];
  const visible=visibleDashboardRows(rows);
  for(const [row,{top,up,down,bottom}] of dashboardMoveButtons){
    const index=visible.indexOf(row);
    top.disabled=index<0||row===rows[0];
    up.disabled=index<=0;
    down.disabled=index<0||index===visible.length-1;
    bottom.disabled=index<0||row===rows.at(-1);
  }
}
function applyDashboardRowOrder(rows){
  let next=dashboard.querySelector(dashboardRowSelector);
  for(const row of rows){
    if(row===next)next=next.nextElementSibling;
    else next.before(row);
  }
  syncDashboardMoveButtons();
}
function restoreDashboardRowOrder(){
  const focused=document.activeElement;
  let saved;
  try{saved=JSON.parse(localStorage.getItem(dashboardRowOrderKey))}catch{}
  const known=Array.isArray(saved)?saved.map(id=>dashboardRowsById.get(id)).filter(Boolean):[];
  const rows=[...new Set([...known,...defaultDashboardRows])];
  // Older saved layouts predate the independent uptime row.
  const uptime=$('uptimePanel');
  if(known.length&&!known.includes(uptime)){
    rows.splice(rows.indexOf(uptime),1);
    rows.splice(rows.indexOf($('legendaryPanel'))+1,0,uptime);
  }
  applyDashboardRowOrder(rows);
  if(focused!==document.activeElement)focused?.focus({preventScroll:true});
}
function moveDashboardRow(row,move){
  const rows=[...dashboard.querySelectorAll(dashboardRowSelector)];
  const visible=visibleDashboardRows(rows);
  const index=visible.indexOf(row);
  if(index<0)return;
  const from=rows.indexOf(row);
  const towardTop=move==='top'||move==='up';
  if(move==='top'||move==='bottom'){
    const to=towardTop?0:rows.length-1;
    if(from===to)return;
    rows.splice(from,1);
    rows.splice(to,0,row);
  }else{
    const neighbor=visible[index+(towardTop?-1:1)];
    if(!neighbor)return;
    const to=rows.indexOf(neighbor);
    [rows[from],rows[to]]=[rows[to],rows[from]];
  }
  applyDashboardRowOrder(rows);
  try{localStorage.setItem(dashboardRowOrderKey,JSON.stringify(rows.map(panel=>panel.id)))}catch{}
  const buttons=dashboardMoveButtons.get(row);
  const focus=[buttons[move],towardTop?buttons.down:buttons.up,towardTop?buttons.bottom:buttons.top]
    .find(button=>!button.disabled);
  focus?.focus();
}
restoreDashboardRowOrder();
const dashboardSizeObserver=new ResizeObserver(syncDashboardMoveButtons);
for(const row of defaultDashboardRows)dashboardSizeObserver.observe(row);
window.addEventListener('storage',event=>{
  if(event.key===dashboardRowOrderKey||event.key===null)restoreDashboardRowOrder();
});
widgetSettingsDialog.addEventListener('close',()=>{
  const controls=panelControls.find(({panel})=>panel.id===configuredWidget);
  if(controls)(controls.restore.hidden?controls.configure:controls.restore)?.focus({preventScroll:true});
});
function readDashboardPanelPreferences(){
  try{
    const saved=JSON.parse(localStorage.getItem(minimizedPreference));
    // Older releases saved only a list of explicitly minimized panels.
    dashboardPanelPreferences=new Map(Array.isArray(saved)?saved.map(id=>[id,true]):Object.entries(saved??{}));
  }catch{}
}
function fitMinimizedRow(){
  if(minimizedRow.hidden)return;
  minimizedRow.removeAttribute('data-compact');
  minimizedRow.toggleAttribute('data-compact',minimizedRow.scrollWidth>minimizedRow.clientWidth);
}
function focusDashboardControl(control,options){
  if(control?.getClientRects().length)control.focus(options);
}
function updateDashboardPanels(){
  let hasMinimized=false;
  let focus;
  for(const {panel,minimize,restore} of panelControls){
    const minimized=dashboardPanelPreferences.get(panel.id)??emptyDashboardPanels.has(panel.id);
    if(minimized&&panel.contains(document.activeElement))focus=restore;
    if(!minimized&&document.activeElement===restore)focus=minimize;
    panel.toggleAttribute('data-panel-minimized',minimized);
    restore.hidden=!minimized;
    hasMinimized||=minimized;
  }
  minimizedRow.hidden=$('liveView').hidden||!hasMinimized;
  fitMinimizedRow();
  focusDashboardControl(focus,{preventScroll:true});
}
function setDashboardPanelEmpty(id,empty){
  if(emptyDashboardPanels.has(id)===empty)return;
  if(empty)emptyDashboardPanels.add(id);else emptyDashboardPanels.delete(id);
  updateDashboardPanels();
}
function setDashboardPanelMinimized(id,minimized,focus){
  readDashboardPanelPreferences();
  dashboardPanelPreferences.set(id,minimized);
  try{localStorage.setItem(minimizedPreference,JSON.stringify(Object.fromEntries(dashboardPanelPreferences)))}catch{}
  updateDashboardPanels();
  renderTimers();
  draw(true);
  focusDashboardControl(focus);
}
window.addEventListener('storage',event=>{
  if(event.key!==minimizedPreference&&event.key!==null)return;
  readDashboardPanelPreferences();
  updateDashboardPanels();
  renderTimers();
  draw(true);
});
setupGlobalPanelViews();
window.addEventListener('panelviewchange',()=>{
  hideFormula();
  renderTimers();
  redrawMeterPreferences();
});
readDashboardPanelPreferences();
updateDashboardPanels();
new ResizeObserver(([entry])=>{
  $('liveView').style.setProperty('--ledger-nav-height',entry.borderBoxSize[0].blockSize+'px');
  fitMinimizedRow();
}).observe(meterToolbar);
window.addEventListener('storage',event=>{
  if(event.key!==overkillPreference && event.key!==null)return;
  hideOverkill=localStorage.getItem(overkillPreference)==='true';
  redrawMeterPreferences();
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
  if(!isSettingsView(view))settingsOpenedFromLive=false;
}
function setArchiveRoute(hash){
  const frame=archiveFrame.contentWindow;
  if(typeof frame.navigateArchiveView==='function')frame.navigateArchiveView(hash.slice(1));
  else archiveFrame.src='archive.html'+hash;
}
function selectView(view,huntId){
  if(!meterNavigation.views.has(view))return;
  const live=view==='live';
  if(isSettingsView(view)&&!$('liveView').hidden)settingsOpenedFromLive=true;
  liveView.hidden=simplifiedLive.hidden=$('editLayout').hidden=!live;
  updateDashboardPanels();
  archiveFrame.hidden=live;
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
  // A previous hunt can finish archiving after the next cave has opened.
  if(ready && activeCave && id!==huntId && localStorage.getItem('ledger-live-on-hunt-start')==='true')return;
  if(!$('liveView').hidden||meterNavigation.current==='recent-hunts'){
    selectView('recent-hunts',id);
    window.scrollTo(0,0);
  }
}
window.addEventListener('message',event=>{
  if(event.source!==archiveFrame.contentWindow||event.origin!==location.origin||archiveFrame.hidden)return;
  if(event.data?.type==='archive-view'&&meterNavigation.views.has(event.data.view))markView(event.data.view);
  if(event.data?.type==='archive-settings-close'&&isSettingsView(meterNavigation.current)){
    if(settingsOpenedFromLive){
      selectView('live');
      meterNavigation.views.get('settings').item.focus();
    }else archiveFrame.contentWindow.closeArchiveSettings();
  }
});

function updateHuntClock(){
  renderTimers();
  if(ready&&activeCave==='')status('Awaiting hunt');
  else if(ready&&context){
    const cave=caveLabel(context,currentCaveTitle(),roomNames.get(context.split('|')[0]));
    status((poetName?poetName+' · ':'')+'Tracking '+cave.replace(/([A-Za-z])(\d+)$/,'$1 $2'));
  }
}
setInterval(updateHuntClock,1000);
setInterval(pollCraftingPreview,50);
updateHuntClock();

const restoredScreen=new URL(location.href).searchParams;
const restoredView=restoredScreen.get('view');
if(restoredView==='leaderboard'){
  const board=restoredScreen.get('board');
  selectView(board==='power'&&meterNavigation.views.has('power-board')?'power-board':board==='hunts'?'hunt-leaderboard':'group-power-rankings');
}else if(restoredView==='loadout-trials'){
  selectView('group-power-rankings');
}else if(restoredView==='records'){
  selectView('recruit-power-rankings');
}else if(restoredView==='options')selectView('history');
else if(meterNavigation.views.has(restoredView))selectView(restoredView);
else draw(true);
