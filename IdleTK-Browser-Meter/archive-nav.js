const archivePages=['history','parties','leaderboard','records','simulator','tiers','backups'];
const embeddedArchive=window.parent!==window;
document.body.classList.toggle('embeddedArchive',embeddedArchive);
function openArchivePage(){
  const [key,tool]=location.hash.slice(1).split('/');
  if(key==='main')return;
  const legacy={ 'compare-builds':'builds', buffs:'buffs', explorer:'explorer', characters:'characters' };
  if(Object.hasOwn(legacy,key)){location.replace('#simulator/'+legacy[key]);return}
  const active=archivePages.includes(key)?key:'history';
  if(embeddedArchive)parent.postMessage({type:'archive-view',view:active},location.origin);
  for(const id of archivePages){
    const page=$(id);page.hidden=id!==active;if(page.tagName==='DETAILS')page.open=id===active;
  }
  for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==active;
  if(active==='simulator'){
    const panel=tool==='builds'?$('simBuildComparison'):tool==='buffs'?$('simCastDetails'):tool==='procs'?$('simProcModel'):tool==='checks'?$('simChecks'):['characters','explorer'].includes(tool)?$(tool):null;
    for(const link of document.querySelectorAll('.simTools a')){
      if(link.hash===location.hash)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
    }
    if(panel){panel.open=true;panel.scrollIntoView({block:'start'})}
  }
  syncSimulatorCasts();
  for(const link of $('archiveNav').querySelectorAll('a')){if(link.hash==='#'+active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}
}
window.addEventListener('hashchange',openArchivePage);
openArchivePage();
