function mountArchivePanelView(panel, {heading, label, keys} = {}) {
  const title = heading || document.getElementById(panel.getAttribute('aria-labelledby'));
  const actions = document.createElement('div');
  actions.className = 'archivePanelActions';
  const button = bindPanelView(panel, label || title.textContent, {keys});
  actions.append(button);
  if(title.closest('.wrDialogHead'))title.closest('.wrDialogHead').querySelector('form').before(actions);
  else if(title.parentElement.classList.contains('huntReportIdentity'))title.parentElement.append(actions);
  else title.before(actions);
  return button;
}

for (const panel of document.querySelectorAll('[data-archive-view]')) {
  const keys = panel.dataset.viewGroup?.split(' ');
  mountArchivePanelView(panel, {label: panel.dataset.viewLabel, keys});
}

const archiveReportTitle = document.getElementById('archiveTitle');
if(archiveReportTitle){
  const reportAction = document.createElement('div');
  reportAction.className = 'archivePanelActions reportViewActions';
  reportAction.append(bindPanelView(null,'Hunt report',{
    controls:'huntDetails',keys:['reportOverviewPanel','reportLootPanel','reportPartyPanel','reportRoomPanel','reportReviewPanel','reportComparisonPanel']
  }));
  archiveReportTitle.before(reportAction);
}

const updateStartView=document.getElementById('updateStartView');
if(updateStartView){
  updateStartView.value=localStorage.getItem('ledger-update-start-view')==='remember'?'remember':'live';
  updateStartView.onchange=()=>localStorage.setItem('ledger-update-start-view',updateStartView.value);
}
const liveOnHuntStart=document.getElementById('liveOnHuntStart');
if(liveOnHuntStart){
  function syncHuntStartSetting(){
    liveOnHuntStart.checked=localStorage.getItem('ledger-live-on-hunt-start')==='true';
  }
  syncHuntStartSetting();
  liveOnHuntStart.onchange=()=>localStorage.setItem('ledger-live-on-hunt-start',String(liveOnHuntStart.checked));
  window.addEventListener('storage',event=>{
    if(!event.key || event.key==='ledger-live-on-hunt-start')syncHuntStartSetting();
  });
}
setupGlobalPanelViews();
