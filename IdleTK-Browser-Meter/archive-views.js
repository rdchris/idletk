function mountArchivePanelView(panel, {heading, label, icon = panel.dataset.archiveView, keys} = {}) {
  const title = heading || document.getElementById(panel.getAttribute('aria-labelledby'));
  const actions = document.createElement('div');
  actions.className = 'archivePanelActions';
  const button = bindPanelView(panel, label || title.textContent, {keys});
  actions.append(button);
  if(title.closest('.wrDialogHead'))title.closest('.wrDialogHead').querySelector('form').before(actions);
  else if(title.parentElement.classList.contains('huntReportIdentity'))title.parentElement.append(actions);
  else title.before(actions);
  if (icon) title.prepend(panelViewIcon(icon, 'modeHeadingIcon'));
  return button;
}

function panelViewIcon(src, className = '') {
  const image = document.createElement('img');
  image.className = ('viewGameIcon ' + className).trim();
  image.src = src;
  image.alt = '';
  return image;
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

document.querySelector('.displayModes').hidden = window.parent !== window;
setupGlobalPanelViews();
