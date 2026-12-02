const ledgerSections = {
  Hunts: [
    ['recent-hunts', 'Recent hunts'],
    ['loadout-trials', 'Compare parties'],
    ['history', 'Hunt archive'],
    ['weapon-records', 'Weapon database'],
    ['leaderboard', 'Leaderboard'],
    ['cave-rankings', 'Cave rankings']
  ],
  Recruits: [
    ['simulator', 'Compare recruits'],
    ['records', 'DPS records']
  ],
  Theory: [
    ['tiers', 'Weapon and skill tiers'],
    ['weapon-data', 'Weapon data']
  ],
  Utilities: [
    ['xp-progress', 'XP progress']
  ],
  Options: [
    ['options', 'Display preferences'],
    ['backups', 'Backups and sync']
  ]
};

function createLedgerNavigation(nav, {meter = false, openView}) {
  const top = document.createElement('div');
  top.className = 'navigationTop';
  const tabList = document.createElement('div');
  tabList.className = 'sectionTabs';
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', 'Sections');
  top.append(tabList, nav.querySelector('.overkillToggle'));
  if (meter) top.append(nav.querySelector('#dashboardTools'));
  nav.prepend(top);

  const views = new Map();
  const groups = [];
  let current;
  const sections = Object.entries(ledgerSections);
  if (meter) sections.unshift(['Live Dashboard', [['live', 'Live Dashboard']]]);
  for (const [title, pages] of sections) {
    const isDashboard = pages[0][0] === 'live';
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = 'tab-' + (isDashboard ? 'live' : title.toLowerCase());
    tab.textContent = title;
    tab.setAttribute('role', 'tab');
    tabList.append(tab);

    if (isDashboard) {
      const panel = document.getElementById('liveView');
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      tab.setAttribute('aria-controls', panel.id);
      tab.onclick = () => { if (current !== 'live') openView('live'); };
      const group = {tab, panel, lastView: 'live'};
      groups.push(group);
      views.set('live', {group});
      continue;
    }

    const panel = document.createElement('div');
    panel.className = 'sectionPages';
    panel.id = 'pages-' + title.toLowerCase();
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.setAttribute('aria-controls', panel.id);
    nav.append(panel);

    const picker = document.createElement('select');
    picker.setAttribute('aria-label', title + ' page');
    picker.onchange = () => openView(picker.value);
    panel.append(picker);
    const group = {tab, panel, picker, lastView: null};
    groups.push(group);
    for (const [id, label] of pages) {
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
      panel.append(item);
      picker.add(new Option(label, id));
      views.set(id, {group, item});
      group.lastView ??= id;
    }
    tab.onclick = () => {
      if (current !== group.lastView) openView(group.lastView);
    };
  }

  tabList.addEventListener('keydown', event => {
    const index = groups.findIndex(group => group.tab === event.target);
    if (index < 0) return;
    const count = groups.length;
    const target = {ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1};
    if (!Object.hasOwn(target, event.key)) return;
    event.preventDefault();
    const {tab} = groups[target[event.key]];
    tab.focus();
    tab.click();
  });

  function mark(id) {
    const view = views.get(id);
    if (!view) return;
    views.get(current)?.item?.removeAttribute('aria-current');
    current = id;
    view.item?.setAttribute('aria-current', 'page');
    view.group.lastView = id;
    if (view.group.picker) view.group.picker.value = id;
    for (const group of groups) {
      const selected = group === view.group;
      group.tab.setAttribute('aria-selected', String(selected));
      group.tab.tabIndex = selected ? 0 : -1;
      group.panel.hidden = !selected;
    }
  }
  mark(meter ? 'live' : 'history');
  return {views, mark, get current() { return current; }};
}

function bindOverkillToggle(onChange) {
  const option = document.getElementById('includeOverkill');
  const sync = () => {option.checked = !hideOverkill};
  option.addEventListener('change', () => {
    hideOverkill = !option.checked;
    localStorage.setItem(overkillPreference, String(hideOverkill));
    onChange();
  });
  sync();
  return sync;
}
