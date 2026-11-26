const archivePages=['history','parties','leaderboard','compare-builds','records','explorer','tiers','characters','backups'];
const embeddedArchive=window.parent!==window;
document.body.classList.toggle('embeddedArchive',embeddedArchive);
function openArchivePage(){
  const key=location.hash.slice(1);if(key==='main')return;const active=archivePages.includes(key)?key:'history';
  if(embeddedArchive)parent.postMessage({type:'archive-view',view:active},location.origin);
  for(const id of archivePages){
    const page=$(id);page.hidden=id!==active;if(page.tagName==='DETAILS')page.open=id===active;
  }
  for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==active;
  for(const link of $('archiveNav').querySelectorAll('a')){if(link.hash==='#'+active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}
}
window.addEventListener('hashchange',openArchivePage);
openArchivePage();
