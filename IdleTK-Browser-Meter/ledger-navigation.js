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

function isSettingsView(view) {
  return view === 'settings' || view === 'backups';
}

function createLedgerNavigation(nav, {meter = false, openView, settingsShortcut, liveStatus}) {
  const views = new Map();
  const standings=typeof PowerBoard!=='undefined';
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
  const sections = meter ? {...ledgerSections, Hunts: [['live', 'Live'], ...ledgerSections.Hunts]} : ledgerSections;
  for (const [title, pages] of Object.entries(sections)) {
    const group = document.createElement('div'), heading = document.createElement('span'), list = document.createElement('ul');
    const key = title.toLowerCase().replace(' & ', ' ').replaceAll(' ', '-');
    group.className = 'navigationGroup';
    group.dataset.group = key;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'menu-' + key);
    heading.id = 'menu-' + key;
    heading.textContent = title==='XP & Standings'&&!standings?'Experience':title;
    for (const [id, label] of pages) {
      if(id==='power-board'&&!standings)continue;
      const item = pageItem(id, label);
      const entry = document.createElement('li');
      entry.append(item);
      if (id === 'live' && liveStatus) {
        item.setAttribute('aria-label', 'Live dashboard');
        item.setAttribute('aria-describedby', liveStatus.id);
        item.append(liveStatus);
      }
      list.append(entry);
    }
    group.append(heading, list);
    directory.append(group);
  }
  const picker=document.createElement('select');
  picker.className='viewPicker';
  picker.setAttribute('aria-label','Switch view');
  for(const [id,{item}] of views)picker.add(new Option(id==='live'?'Live':item.textContent,id));
  picker.add(new Option('Settings','settings'));
  picker.onchange=()=>openView(picker.value);
  nav.prepend(directory,picker);
  // Move the same status node so connection errors stay visible at narrow widths.
  if(liveStatus){
    const narrow=matchMedia('(max-width: 700px)');
    const moveStatus=()=> (narrow.matches?nav:views.get('live').item).append(liveStatus);
    narrow.addEventListener('change',moveStatus);
    moveStatus();
  }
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
    picker.value=views.get(id)?.item.dataset.view||id;
    view.item.setAttribute('aria-current', 'page');
  }
  mark(meter ? 'live' : 'history');
  return {views, mark, get current() { return current; }};
}
