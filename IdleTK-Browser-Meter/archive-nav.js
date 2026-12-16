const embeddedArchive=window.parent!==window;
document.body.classList.toggle('embeddedArchive',embeddedArchive);
document.querySelector('.skip').addEventListener('click',event=>{
  event.preventDefault();
  $('main').focus();
});
function navigateArchiveView(view,state=null){
  if(location.hash==='#'+view)return false;
  if(isSettingsView(view)){
    const from=location.hash.slice(1).split('/')[0];
    const depth=history.state?.settingsDepth||0;
    // Go back to the original entry on close so report links keep their history state.
    if(!isSettingsView(from)||depth)state={...state,settingsDepth:depth+1};
  }
  // A native fragment jump moves focus out of the navigation while choosing a page.
  const oldURL=location.href;
  history.pushState(state,'','#'+view);
  window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:location.href}));
  return true;
}
function syncRankLabels(){
  for(const [picker,toggle] of [['huntMetric','rankIncludeCharms'],['recentMetric','recentIncludeCharms']]){
    const suffix=$(toggle).checked?' with charms':' without charms';
    $(picker).querySelector('[value="rate"]').textContent='XP/hour'+suffix;
    $(picker).querySelector('[value="xp"]').textContent='Kill XP'+suffix;
  }
}
for(const toggle of ['rankIncludeCharms','recentIncludeCharms'])$(toggle).addEventListener('change',syncRankLabels);
syncRankLabels();
const archiveNav=$('archiveNav');
const archiveNavigation=createLedgerNavigation(archiveNav,{
  openView:navigateArchiveView,settingsShortcut:$('settingsShortcut')
});
const archivePages=[...archiveNavigation.views.keys()];
if(!embeddedArchive)new ResizeObserver(([entry])=>{
  document.documentElement.style.setProperty('--ledger-nav-height',entry.borderBoxSize[0].blockSize+'px');
}).observe(archiveNav);
const refreshCaveRankings=setupCaveRankings();
const huntPowerRankings=setupHuntPowerRankings();
const huntRankSample=$('huntRankSample');
function updateGroupControls(section) {
  const groups = section === 'group-power-rankings';
  $('huntGroupModeLabel').hidden = !groups;
  if(groups)$('groupPowerTitle').textContent=$('huntGroupMode').checked?'Groups':'Hunt entries';
  $('huntRankSampleLabel').hidden = !boardLinks.has(section) || section === 'hunt-leaderboard' ||
    (groups && !$('huntGroupMode').checked);
}
$('huntGroupMode').addEventListener('change', () => updateGroupControls(visibleArchivePage));
let preferredHuntRankSample=huntRankSample.value;
huntRankSample.onchange=()=>{preferredHuntRankSample=huntRankSample.value};
bestHuntFilters=setupBestHuntFilters(()=>{
  if(!$('hunt-leaderboard').hidden){
    rankLimit=30;
    renderHuntRanks();
    refreshCharacterRanks().catch(fail);
  }
  huntPowerRankings.render();
  if(!$('recruit-power-rankings').hidden)renderRecruitPowerRankings(recruitPowerHunts);
});
let focusAfterSettings=false;
function closeArchiveSettings(){
  focusAfterSettings=true;
  const depth=history.state?.settingsDepth;
  if(depth)history.go(-depth);
  else navigateArchiveView('history');
}
$('closeSettings').onclick=()=>{
  if(embeddedArchive)parent.postMessage({type:'archive-settings-close'},location.origin);
  else closeArchiveSettings();
};
for(const link of [$('openBackups'),$('backToSettings')]){
  link.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    navigateArchiveView(link.hash.slice(1));
  };
}
const archiveReportBack=$('archiveReportBack');
archiveReportBack.onclick=event=>{
  if(!history.state?.archiveReportReturn||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  history.go(-(history.state.archiveReportDepth||1));
};
const boardLinks = new Map();
for (const [id, label] of huntBoardModes) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.textContent = label;
  link.onclick = event => {
    if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigateArchiveView(id);
  };
  $('huntBoardModes').append(link);
  boardLinks.set(id, link);
}
let visibleArchivePage;
function openArchivePage(){
  const [key,tool,hunt,actor]=location.hash.slice(1).split('/');
  if(key==='options'){location.replace('#history');return}
  if(key==='leaderboard'){
    location.replace(tool==='hunts'?'#hunt-leaderboard':tool==='power'&&archivePages.includes('power-board')?'#power-board':'#group-power-rankings');return;
  }
  if(key==='loadout-trials'||(key==='hunt-power-rankings'&&tool==='groups')){
    location.replace('#group-power-rankings');return;
  }
  if(key==='records'){
    location.replace(tool==='poet'?'#hunt-leaderboard':'#recruit-power-rankings');return;
  }
  const section=archivePages.includes(key)?key:'history';
  if(section!=='backups')$('backupReceipt').textContent='';
  $('huntBoardHeader').hidden=!boardLinks.has(section);
  const allTime=section==='recruit-power-rankings';
  $('huntMetricLabel').hidden=$('huntScoreOptions').hidden=allTime;
  updateGroupControls(section);
  huntRankSample.options[0].hidden=allTime;
  huntRankSample.value=allTime&&preferredHuntRankSample==='latest'?'best':preferredHuntRankSample;
  for(const [id,link] of boardLinks){
    if(id===section)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const report=section==='history'&&tool==='hunt'&&Boolean(hunt);
  const wasReport=$('history').hasAttribute('data-report');
  const origin=wasReport&&!report&&history.state?.huntReportOrigin;
  const restore=origin&&origin.route===location.hash;
  const returnFocus=wasReport&&!report&&
    (document.activeElement===archiveReportBack||$('huntDetails').contains(document.activeElement)||document.activeElement===$('archiveTitle'));
  $('history').toggleAttribute('data-report',report);
  archiveReportBack.hidden=!report;
  $('archiveTitle').textContent=report?'Hunt report':'Archived Hunts';
  if(!report&&wasReport){
    $('huntDetails').hidden=true;
    archiveHuntDetail=null;
    detailVersion++;
  }
  if(embeddedArchive)parent.postMessage({type:'archive-view',view:section},location.origin);
  for(const id of archivePages)$(id).hidden=id!==section;
  if(!restore&&(visibleArchivePage!==section||wasReport!==report))window.scrollTo(0,0);
  if((returnFocus&&!restore)||focusAfterSettings||(visibleArchivePage!==section&&isSettingsView(section))){
    focusAfterSettings=false;
    const heading=$(section).querySelector('h2');
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
  }
  let listReady;
  if(visibleArchivePage!==section){
    visibleArchivePage=section;
    if(section==='hunt-leaderboard')listReady=refreshHuntRanks();
    if(section==='hunt-power-rankings'||section==='group-power-rankings')listReady=huntPowerRankings.refresh();
    if(section==='cave-rankings')refreshCaveRankings();
    if(section==='recruit-power-rankings')listReady=refreshRecruitPowerRankings();
  }
  if(section==='history'){
    if(report){
      const route=history.state?.archiveReportReturn||'#history';
      const parent=route.slice(1).split('/')[0];
      archiveReportBack.href=route;
      const cave=parent==='history'&&huntArchive?.caves.find(c=>caveArchiveUrl(c.key)===route);
      archiveReportBack.textContent='← '+(cave?.name||archiveNavigation.views.get(parent)?.item.textContent||'Hunt archive');
      try{showArchivedHunt(decodeURIComponent(hunt),{actor:actor&&decodeURIComponent(actor)}).catch(fail)}catch(error){fail(error)}
    }else listReady=openHuntArchive(tool);
  }
  if(section==='recent-hunts'){
    recentHuntId='';
    try{recentHuntId=decodeURIComponent(tool||'')}catch{}
    listReady=refreshHuntArchive().catch(fail);
  }
  if(restore)Promise.resolve(listReady).then(()=>requestAnimationFrame(()=>{
    if(location.hash===origin.route)restoreHuntReportOrigin(origin,$(section).querySelector('h2'));
  }));
  if(section==='xp-progress')refreshXpProgress();
  if(section==='weapon-records')refreshWeaponRecords();
  else if($('wrDialog').open)$('wrDialog').close();
  archiveNavigation.mark(section);
}
function refreshArchiveDamage(){
  refreshHuntDuel().catch(fail);
  if(visibleArchivePage==='history'&&$('history').hasAttribute('data-report'))refreshHuntDamageDetails();
  else if(visibleArchivePage==='history'||visibleArchivePage==='recent-hunts'){
    refreshHuntArchive().catch(fail);
    if(visibleArchivePage==='recent-hunts')refreshCharacterRanks().catch(fail);
  }
  if(visibleArchivePage==='hunt-leaderboard')refreshHuntRanks();
  if(visibleArchivePage==='hunt-power-rankings'||visibleArchivePage==='group-power-rankings')huntPowerRankings.refresh();
  if(visibleArchivePage==='cave-rankings')refreshCaveRankings();
  if(visibleArchivePage==='recruit-power-rankings')refreshRecruitPowerRankings();
  if(visibleArchivePage==='weapon-records')refreshWeaponRecords();

}
async function showDamageCoverage(){
  if(!$('damageCoverage').open||$('history').hidden)return;
  $('healthCoverage').textContent='Reading hunt records…';
  let hunts=0,complete=0,rows=0,known=0;
  await visitCompactEvidenceHunts(records=>{
    let missing=false;
    for(const row of records){
      rows++;
      const field=Number.isFinite(row.standardDamage)?'standardDamage':'damage';
      if(effectiveValue(row,field)!==null)known++;
      else missing=true;
    }
    hunts++;if(!missing)complete++;
  },{includeExcluded:true,effective:false});
  $('healthCoverage').textContent=meterNumber(complete)+' of '+meterNumber(hunts)+' hunts have a reading for every stored damage total. '+
    meterNumber(known)+' of '+meterNumber(rows)+' actor records can exclude overkill. Older positive totals need target HP from the original hit. A dash means that reading is unavailable.';
}
function refreshDamageCoverage(){showDamageCoverage().catch(()=>{$('healthCoverage').textContent='Could not read archived damage coverage.'})}
$('damageCoverage').addEventListener('toggle',refreshDamageCoverage);
$('refresh').addEventListener('click',refreshDamageCoverage);
$('refresh').addEventListener('click',refreshRecruitPowerRankings);
archiveCheckpoints.addEventListener('message',({data})=>{
  if(data?.finished||(data?.changedHunts?.length&&!Object.hasOwn(data,'liveHunt')))refreshRecruitPowerRankings();
});
bindOverkillSwitch($('archiveOverkillToggle'),refreshArchiveDamage);
window.addEventListener('hashchange',openArchivePage);
setupXpProgress();
setupWeaponRecords();
openArchivePage();
