const embeddedArchive=window.parent!==window;
document.body.classList.toggle('embeddedArchive',embeddedArchive);
function navigateArchiveView(view){
  if(location.hash==='#'+view)return;
  // A native fragment jump moves focus out of the navigation while choosing a page.
  const oldURL=location.href;
  history.pushState(null,'','#'+view);
  window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:location.href}));
}
const archiveNavigation=createLedgerNavigation($('archiveNav'),{openView:navigateArchiveView});
const archivePages=[...archiveNavigation.views.keys(),'power-board'];
function openArchivePage(){
  const [key,tool,hunt]=location.hash.slice(1).split('/');
  if(key==='main')return;
  if(key==='power-board'){location.replace('#leaderboard/power');return}
  const legacy={ 'compare-builds':'builds', buffs:'buffs', explorer:'explorer', characters:'characters' };
  if(Object.hasOwn(legacy,key)){location.replace('#simulator/'+legacy[key]);return}
  const active=archivePages.includes(key)?key:'history';
  const power=active==='leaderboard'&&tool==='power';
  const section=power?'power-board':active;
  for(const link of $('boardNav').querySelectorAll('a')){
    if(link.hash===(power?'#leaderboard/power':'#leaderboard'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  if(embeddedArchive)parent.postMessage({type:'archive-view',view:active,board:power?'power':''},location.origin);
  for(const id of archivePages){
    const page=$(id);page.hidden=id!==section;if(page.tagName==='DETAILS')page.open=id===section;
  }
  for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==active;
  if(active==='records')openRecordPage(tool,hunt);
  if(active==='simulator'){
    const routes={builds:'simBuildComparison',buffs:'simCastDetails',characters:'characters',explorer:'explorer'};
    const selected=Object.hasOwn(routes,tool)?tool:'builds';
    const panel=$(routes[selected]);
    for(const link of document.querySelectorAll('#simulator .simTools a')){
      if(link.hash==='#simulator/'+selected)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
    }
    for(const [key,id] of Object.entries(routes)){
      const toolPanel=$(id),current=key===selected;
      toolPanel.hidden=!current;
      toolPanel.open=current;
    }
    if(tool&&tool===selected)panel.scrollIntoView({block:'start'});
  }
  if(active==='history'){
    if(tool==='hunt'&&hunt){
      openHuntArchive();
      try{openArchivedHunt(decodeURIComponent(hunt)).catch(fail)}catch(error){fail(error)}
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
window.addEventListener('hashchange',openArchivePage);
setupCaveRankings();
setupXpProgress();
setupWeaponHistory();
setupWeaponRecords();
openArchivePage();
