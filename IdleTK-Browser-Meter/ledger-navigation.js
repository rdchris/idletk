const huntBoardModes = [
  ['group-power-rankings', 'Groups'],
  ['hunt-power-rankings', 'Recruits'],
  ['hunt-leaderboard', 'Hunts'],
  ['recruit-power-rankings', 'All-time recruits']
];

const ledgerSections = {
  Hunts: [
    ['recent-hunts', 'Recent Hunts'],
    ['history', 'Archived Hunts'],
    ['group-power-rankings', 'Best Hunts']
  ],
  'Hunt Data': [
    ['weapon-records', 'Weapons Data'],
    ['cave-rankings', 'Cave Data']
  ],
  'XP & Standings': [
    ['xp-progress', 'Your XP History'],
    ['power-board', 'Top 100']
  ]
};

const ledgerPageIcons = {
  live: 'icons/menu-pulse.png',
  'recent-hunts': 'icons/menu-clock.png',
  history: 'icons/menu-scroll.png',
  'group-power-rankings': 'icons/menu-trophy.png',
  'weapon-records': 'weapon-icons/do.png',
  'cave-rankings': 'icons/menu-cave.png',
  'power-board': 'icons/power-board.jpg',
  settings: 'icons/menu-gear.png'
};

const meterGroupIcons = {
  Hunts: 'weapon-icons/war_axe.png',
  'Hunt Data': 'icons/leaderboard-board.png',
  'XP & Standings': 'icons/compass.png'
};

function isSettingsView(view) {
  return view === 'settings' || view === 'backups';
}

function createLedgerNavigation(nav, {meter = false, openView, settingsShortcut, liveStatus}) {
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
    if (id === 'xp-progress') {
      const bars = document.createElement('span');
      bars.className = 'navigationXpIcon';
      bars.setAttribute('aria-hidden', 'true');
      item.prepend(bars);
    } else {
      const icon = document.createElement('img');
      icon.className = 'navigationIcon';
      icon.src = ledgerPageIcons[id];
      icon.alt = '';
      icon.width = id === 'power-board' ? 18 : 16;
      icon.height = 16;
      item.prepend(icon);
    }
    views.set(id, {item});
    return item;
  }

  const directory = document.createElement('div');
  directory.className = 'navigationDirectory';
  const sections = meter ? {...ledgerSections, Hunts: [['live', 'Live'], ...ledgerSections.Hunts]} : ledgerSections;
  for (const [title, pages] of Object.entries(sections)) {
    const group = document.createElement('div'), heading = document.createElement('span'), list = document.createElement('ul');
    const key = title.toLowerCase().replace(' & ', ' ').replaceAll(' ', '-');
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
      const entry = document.createElement('li');
      entry.append(item);
      if (id === 'live' && liveStatus) {
        entry.className = 'liveNavigation';
        item.setAttribute('aria-describedby', liveStatus.id);
        entry.append(liveStatus);
      }
      list.append(entry);
    }
    group.append(heading, list);
    directory.append(group);
  }
  nav.prepend(directory);
  const settingsItem = pageItem('settings', 'Settings');
  settingsItem.classList.add('settingsButton');
  settingsItem.setAttribute('aria-controls', meter ? 'archiveView' : 'settings');
  settingsShortcut.append(settingsItem);
  views.set('backups', views.get('settings'));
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
