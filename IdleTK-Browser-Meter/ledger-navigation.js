const ledgerSections = {
  Leaderboards: [
    ['group-power-rankings', 'Group power rankings'],
    ['hunt-power-rankings', 'Recruit power rankings'],
    ['recruit-power-rankings', 'All-time recruit rankings'],
    ['weapon-records', 'Weapon leaderboard'],
    ['hunt-leaderboard', 'Hunt leaderboard'],
    ['cave-rankings', 'Cave rankings'],
    ['power-board', 'Power Board · Top 100']
  ],
  Hunts: [
    ['recent-hunts', 'Recent hunts'],
    ['history', 'Hunt archive']
  ],
  Research: [
    ['simulator', 'Compare recruits'],
    ['tiers', 'Weapon and skill tiers'],
    ['weapon-data', 'Weapon data']
  ],
  Utilities: [
    ['xp-progress', 'XP progress'],
    ['backups', 'Backups and sync']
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

  const top = document.createElement('div');
  top.className = 'navigationTop';
  if (meter) {
    const dashboard = pageItem('live', 'Live Dashboard');
    dashboard.setAttribute('aria-controls', 'liveView');
    top.append(dashboard);
  }
  const controls = nav.querySelector('[data-navigation-controls]');
  if (controls) top.append(controls);
  nav.prepend(top);

  const directory = document.createElement('div');
  directory.className = 'navigationDirectory';
  for (const [title, pages] of Object.entries(ledgerSections)) {
    const group = document.createElement('div'), heading = document.createElement('h2'), list = document.createElement('ul');
    const key = title.toLowerCase();
    group.className = 'navigationGroup';
    group.dataset.group = key;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'menu-' + key);
    heading.id = 'menu-' + key;
    heading.textContent = title;
    for (const [id, label] of pages) {
      const entry = document.createElement('li');
      entry.append(pageItem(id, label));
      list.append(entry);
    }
    group.append(heading, list);
    directory.append(group);
  }
  top.after(directory);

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
