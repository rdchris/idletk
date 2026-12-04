const huntBoardModes = [
  ['group-power-rankings', 'Groups'],
  ['hunt-power-rankings', 'Recruits'],
  ['hunt-leaderboard', 'Hunts'],
  ['recruit-power-rankings', 'All-time recruits']
];

const ledgerSections = {
  Leaderboards: [
    ['group-power-rankings', 'hunts'],
    ['weapon-records', 'Legendary weapons data'],
    ['cave-rankings', 'Caves']
  ],
  Hunts: [
    ['recent-hunts', 'Recent'],
    ['history', 'Archive']
  ],
  'Power boards': [
    ['xp-progress', 'personal XP progress'],
    ['power-board', 'Power board tracker'],
    ['backups', 'Backups & sync']
  ]
};

const meterGroupIcons = {
  Leaderboards: 'icons/leaderboard-board.png',
  Hunts: 'weapon-icons/war_axe.png',
  'Power boards': 'icons/compass.png'
};

function createLedgerNavigation(nav, {meter = false, openView, actions}) {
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
  const sections = meter ? {Dashboard: [['live', 'Live Dashboard']], ...ledgerSections} : ledgerSections;
  for (const [title, pages] of Object.entries(sections)) {
    const group = document.createElement('div'), heading = document.createElement('span'), list = document.createElement('ul');
    const key = title.toLowerCase().replaceAll(' ', '-');
    group.className = 'navigationGroup';
    group.dataset.group = key;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'menu-' + key);
    heading.id = 'menu-' + key;
    heading.textContent = title;
    if (meter && meterGroupIcons[title]) {
      const icon = document.createElement('img');
      icon.src = meterGroupIcons[title];
      icon.alt = '';
      icon.width = 16;
      icon.height = 16;
      heading.prepend(icon);
    }
    for (const [id, label] of pages) {
      const item = pageItem(id, label);
      if (actions && id === 'backups') {
        item.id = 'meterBackups';
        item.setAttribute('aria-controls', 'archiveView');
        actions.prepend(item);
        continue;
      }
      const entry = document.createElement('li');
      entry.append(item);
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
