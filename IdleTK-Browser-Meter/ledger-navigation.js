const huntBoardModes = [
  ['group-power-rankings', 'Groups'],
  ['hunt-power-rankings', 'Recruits'],
  ['hunt-leaderboard', 'Hunts'],
  ['recruit-power-rankings', 'All-time recruits']
];

const ledgerSections = {
  Leaderboards: [
    ['group-power-rankings', 'Hunt'],
    ['weapon-records', 'Weapons'],
    ['cave-rankings', 'Caves'],
    ['power-board', 'Top 100']
  ],
  Hunts: [
    ['recent-hunts', 'Recent'],
    ['history', 'Archive']
  ],
  Utilities: [
    ['xp-progress', 'XP progress'],
    ['backups', 'Backups & sync']
  ]
};

function createLedgerNavigation(nav, {meter = false, openView}) {
  const views = new Map();
  let current;

  function pageItem(id, label) {
    const item = document.createElement(meter ? 'button' : 'a');
    if (meter) {
      item.type = 'button';
      item.onclick = () => openView(id);
    } else {
      item.href = '#' + id;
      item.onclick = event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openView(id);
      };
    }
    item.dataset.view = id;
    item.textContent = label;
    views.set(id, {item});
    return item;
  }

  const directory = document.createElement('div');
  directory.className = 'navigationDirectory';
  const sections = meter ? {Dashboard: [['live', 'Dashboard']], ...ledgerSections} : ledgerSections;
  const meterLabels = {'group-power-rankings':'Hunt ranks', 'recent-hunts':'Recent hunts'};
  for (const [title, pages] of Object.entries(sections)) {
    const group = document.createElement('div'), heading = document.createElement('span'), list = document.createElement('ul');
    const key = title.toLowerCase();
    group.className = 'navigationGroup';
    group.dataset.group = key;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'menu-' + key);
    heading.id = 'menu-' + key;
    heading.textContent = title;
    for (const [id, label] of pages) {
      const entry = document.createElement('li');
      entry.append(pageItem(id, meter ? meterLabels[id] || label : label));
      list.append(entry);
    }
    group.append(heading, list);
    directory.append(group);
  }
  nav.prepend(directory);
  if (meter) views.get('live').item.setAttribute('aria-controls', 'liveView');
  for (const [id] of huntBoardModes) views.set(id, views.get('group-power-rankings'));
  function mark(id) {
    const view = views.get(id);
    if (!view) return;
    views.get(current)?.item.removeAttribute('aria-current');
    current = id;
    view.item.setAttribute('aria-current', 'page');
  }
  mark(meter ? 'live' : 'history');
  return {views, mark, get current() { return current; }};
}
