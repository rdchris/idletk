const embeddedArchive=window.parent!==window;
document.body.classList.toggle('embeddedArchive',embeddedArchive);
document.querySelector('.skip').addEventListener('click',event=>{
  event.preventDefault();
  $('main').focus();
});
function navigateArchiveView(view,state=null){
  if(location.hash==='#'+view)return false;
  // A native fragment jump moves focus out of the navigation while choosing a page.
  const oldURL=location.href;
  history.pushState(state,'','#'+view);
  window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:location.href}));
  return true;
}
const archiveNavigation=createLedgerNavigation($('archiveNav'),{openView:navigateArchiveView});
const archivePages=[...archiveNavigation.views.keys(),'power-board','group-power-rankings'];
const refreshCaveRankings=setupCaveRankings();
const huntPowerRankings=setupHuntPowerRankings();
const archiveReportBack=$('archiveReportBack');
archiveReportBack.onclick=event=>{
  if(!history.state?.archiveReportReturn||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  history.back();
};
let visibleArchivePage;
function openArchivePage(){
  const [key,tool,hunt,actor]=location.hash.slice(1).split('/');
  if(key==='options'){location.replace('#history');return}
  if(key==='power-board'){location.replace('#leaderboard/power');return}
  if(key==='loadout-trials'||key==='group-power-rankings'||(key==='hunt-power-rankings'&&tool==='groups')){
    location.replace('#leaderboard');return;
  }
  const legacy={ 'compare-builds':'builds', buffs:'buffs', explorer:'explorer', characters:'characters' };
  if(Object.hasOwn(legacy,key)){location.replace('#simulator/'+legacy[key]);return}
  const active=archivePages.includes(key)?key:'history';
  const board=active==='leaderboard'&&['hunts','power'].includes(tool)?tool:'';
  const section=active!=='leaderboard'?active:board==='power'?'power-board':board==='hunts'?'leaderboard':'group-power-rankings';
  $('archiveOverkill').hidden=!viewUsesDamage(section);
  const report=active==='history'&&tool==='hunt'&&Boolean(hunt);
  const wasReport=$('history').hasAttribute('data-report');
  const returnFocus=wasReport&&!report&&
    (document.activeElement===archiveReportBack||$('huntDetails').contains(document.activeElement)||document.activeElement===$('archiveTitle'));
  $('history').toggleAttribute('data-report',report);
  archiveReportBack.hidden=!report;
  $('archiveTitle').textContent=report?'Hunt report':'Hunt archive';
  if(!report&&wasReport){
    $('huntDetails').hidden=true;
    archiveHuntDetail=null;
    detailVersion++;
  }
  for(const link of $('boardNav').querySelectorAll('a')){
    if(link.hash===('#leaderboard'+(board?'/'+board:'')))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  if(embeddedArchive)parent.postMessage({type:'archive-view',view:active,board},location.origin);
  for(const id of archivePages)$(id).hidden=id!==section;
  for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==active;
  const rankControls={leaderboard:'huntLeaderboardControls','hunt-power-rankings':'huntPowerControls','group-power-rankings':'groupPowerControls'};
  if(Object.hasOwn(rankControls,section)){
    const slot=$(rankControls[section]);
    if(!$('huntRankSettings').isSameNode(slot.firstElementChild))slot.append($('huntRankSettings'));
  }
  if(visibleArchivePage!==section||wasReport!==report)window.scrollTo(0,0);
  if(returnFocus){
    const heading=$(section).querySelector('h2');
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
  }
  if(visibleArchivePage!==section){
    visibleArchivePage=section;
    if(section==='leaderboard')refreshHuntRanks();
    if(section==='hunt-power-rankings'||section==='group-power-rankings')huntPowerRankings.refresh();
    if(section==='cave-rankings')refreshCaveRankings();
    if(section==='tiers')updateTiers();
    if(section==='recruit-power-rankings')refreshRecruitPowerRankings();
  }
  if(active==='records')openRecordPage(tool,hunt);
  if(active==='simulator'){
    const routes={builds:'simBuildComparison',buffs:'simCastDetails',characters:'characters',explorer:'explorer'};
    const selected=Object.hasOwn(routes,tool)?tool:'builds';
    for(const link of document.querySelectorAll('#simulator .simTools a')){
      if(link.hash==='#simulator/'+selected)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
    }
    for(const [key,id] of Object.entries(routes)){
      const toolPanel=$(id),current=key===selected;
      toolPanel.hidden=!current;
      toolPanel.open=current;
    }
  }
  if(active==='history'){
    if(report){
      const route=history.state?.archiveReportReturn||'#history';
      const parent=route.slice(1).split('/')[0];
      archiveReportBack.href=route;
      archiveReportBack.textContent='← '+(archiveNavigation.views.get(parent)?.item.textContent||'Hunt archive');
      try{showArchivedHunt(decodeURIComponent(hunt),{actor:actor&&decodeURIComponent(actor)}).catch(fail)}catch(error){fail(error)}
    }else openHuntArchive(tool);
  }
  if(active==='recent-hunts'){
    recentHuntId='';
    try{recentHuntId=decodeURIComponent(tool||'')}catch{}
    refreshHuntArchive().catch(fail);
    window.scrollTo(0,0);
  }
  if(active==='xp-progress')refreshXpProgress();
  if(active==='weapon-data')refreshWeaponHistory();
  if(active==='weapon-records')refreshWeaponRecords();
  else if($('wrDialog').open)$('wrDialog').close();
  syncSimulatorCasts();
  syncArchiveComparison().catch(fail);
  archiveNavigation.mark(active);
}
function refreshArchiveDamage(){
  comparisonDirty=true;comparisonRoster=null;
  refreshHuntDuel().catch(fail);
  if(visibleArchivePage==='history'&&$('history').hasAttribute('data-report'))refreshHuntDamageDetails();
  else if(visibleArchivePage==='history'||visibleArchivePage==='recent-hunts'){
    refreshHuntArchive().catch(fail);
    if(visibleArchivePage==='recent-hunts')refreshCharacterRanks().catch(fail);
  }
  if(visibleArchivePage==='leaderboard')refreshHuntRanks();
  if(visibleArchivePage==='hunt-power-rankings'||visibleArchivePage==='group-power-rankings')huntPowerRankings.refresh();
  if(visibleArchivePage==='cave-rankings')refreshCaveRankings();
  if(visibleArchivePage==='records')loadBests().catch(fail);
  if(visibleArchivePage==='recruit-power-rankings')refreshRecruitPowerRankings();
  if(visibleArchivePage==='weapon-records')refreshWeaponRecords();
  if(visibleArchivePage==='weapon-data')refreshWeaponHistory();
  if(visibleArchivePage==='tiers')updateTiers();
  if(visibleArchivePage==='simulator'){
    syncArchiveComparison().catch(fail);
    if(castPanelActive)showCastSource().catch(castFailure);
    if($('explorer').open)refreshBuilds();
  }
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
  $('healthCoverage').textContent=complete.toLocaleString()+' of '+hunts.toLocaleString()+' hunts have a reading for every stored damage total. '+
    known.toLocaleString()+' of '+rows.toLocaleString()+' actor records can exclude overkill. Older positive totals need target HP from the original hit. A dash means that reading is unavailable.';
}
function refreshDamageCoverage(){showDamageCoverage().catch(()=>{$('healthCoverage').textContent='Could not read archived damage coverage.'})}
$('damageCoverage').addEventListener('toggle',refreshDamageCoverage);
$('refresh').addEventListener('click',refreshDamageCoverage);
$('refresh').addEventListener('click',refreshRecruitPowerRankings);
archiveCheckpoints.addEventListener('message',({data})=>{
  if(data?.finished||(data?.changedHunts?.length&&!Object.hasOwn(data,'liveHunt')))refreshRecruitPowerRankings();
});
bindOverkillSwitch($('archiveOverkillToggle'),refreshArchiveDamage,document.querySelectorAll('select[data-overkill-basis]'));
window.addEventListener('hashchange',openArchivePage);
setupXpProgress();
setupWeaponHistory();
setupWeaponRecords();
openArchivePage();
