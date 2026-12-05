// One profile preference keeps the meter, its archive frame and separate windows in sync.
const panelViewPreference = 'ledger-panel-views';
const overviewViewKeys = ['damagePanel', 'xpRatePanel', 'xpBarPanel', 'huntTimePanel'];
const panelViewBindings = new WeakMap();

function defaultPanelView(key, base) {
  return key === 'legendaryPanel' && base === 'simple' ? 'minimal' : base;
}

function readPanelViews() {
  try {
    const saved = JSON.parse(localStorage.getItem(panelViewPreference));
    if (saved?.base === 'simple' || saved?.base === 'detailed') {
      const overrides = Object.fromEntries(Object.entries(saved.overrides ?? {})
        .filter(([key, mode]) => mode !== defaultPanelView(key, saved.base) &&
          (mode === 'simple' || mode === 'detailed' || (key === 'legendaryPanel' && mode === 'minimal'))));
      return {base: saved.base, overrides};
    }
  } catch {}
  const legacy = new Map([
    ['huntDashboard', overviewViewKeys],
    ...['crafterTimers', 'lootPanel', 'consumablesPanel', 'uptimePanel', 'legendaryPanel', 'combatPanel']
      .map(key => [key, [key]])
  ]);
  const overrides = {};
  for (const [key, panels] of legacy) {
    if (localStorage.getItem('ledger-simple-' + key) === 'false') {
      for (const panel of panels) overrides[panel] = 'detailed';
    }
  }
  return {base: 'simple', overrides};
}

let panelViews = readPanelViews();

function effectivePanelView(key) {
  return Object.hasOwn(panelViews.overrides, key) ?
    panelViews.overrides[key] : defaultPanelView(key, panelViews.base);
}

function setPanelView(keys, mode) {
  // Re-read before changing a widget so a recent choice in another window is included.
  const saved = readPanelViews();
  if (!keys) return savePanelViews({base: mode, overrides: {}});
  for (const key of keys) {
    if (mode === defaultPanelView(key, saved.base)) delete saved.overrides[key];
    else saved.overrides[key] = mode;
  }
  savePanelViews(saved);
}

function savePanelViews(next) {
  panelViews = next;
  localStorage.setItem(panelViewPreference, JSON.stringify(next));
  syncPanelViews();
}

function syncPanelButton(button) {
  const {panel, label, keys} = panelViewBindings.get(button);
  const detailed = keys.every(key => effectivePanelView(key) === 'detailed');
  if (panel?.id === 'legendaryPanel') {
    const mode = effectivePanelView(panel.id);
    pressChoice(button, mode);
    const changed = panel.dataset.viewMode !== mode;
    panel.dataset.viewMode = mode;
    panel.toggleAttribute('data-simple', !detailed);
    if (changed && detailed) panel.querySelector('#weaponTimers').open = true;
    return;
  }
  button.textContent = detailed ? 'Less' : 'Details';
  button.setAttribute('aria-label', (detailed ? 'Show summary for ' : 'Show details for ') + label);
  button.setAttribute('aria-expanded', String(detailed));
  if (!panel) return;
  const changed = panel.dataset.viewMode !== (detailed ? 'detailed' : 'simple');
  panel.dataset.viewMode = detailed ? 'detailed' : 'simple';
  panel.toggleAttribute('data-simple', !detailed);
  if (detailed && changed) {
    for (const disclosure of panel.querySelectorAll(':scope > details[data-view-open]')) {
      disclosure.open = localStorage.getItem('ledger-disclosure-' + disclosure.id) !== 'closed';
    }
  }
}

function bindPanelView(panel, label, {button, controls, keys = [panel?.id]} = {}) {
  if (panel?.id === 'legendaryPanel') {
    const modes = document.createElement('div');
    modes.className = 'choiceButtons';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', label + ' view');
    modes.setAttribute('data-view-toggle', '');
    panel.setAttribute('data-view-panel', '');
    for (const [mode, name] of [['simple','Normal'], ['detailed','Detailed'], ['minimal','Minimal']]) {
      const choice = choiceButton(mode, name);
      choice.setAttribute('aria-controls', panel.id);
      modes.append(choice);
    }
    panelViewBindings.set(modes, {panel, label, keys});
    syncPanelButton(modes);
    bindChoiceButtons(modes, mode => setPanelView(keys, mode));
    return modes;
  }
  if (!button) button = document.createElement('button');
  button.type = 'button';
  button.classList.add('panelViewMode');
  button.setAttribute('data-view-toggle', '');
  if (controls) button.setAttribute('aria-controls', controls);
  else if (panel?.id) button.setAttribute('aria-controls', panel.id);
  if (panel) panel.setAttribute('data-view-panel', '');
  panelViewBindings.set(button, {panel, label, keys});
  syncPanelButton(button);
  for (const disclosure of panel?.querySelectorAll(':scope > details[data-view-open]') || []) {
    disclosure.addEventListener('toggle', () => {
      if (panel.dataset.viewMode === 'detailed') {
        localStorage.setItem('ledger-disclosure-' + disclosure.id, disclosure.open ? 'open' : 'closed');
      }
    });
  }
  button.addEventListener('click', () => setPanelView(keys,
    keys.every(key => effectivePanelView(key) === 'detailed') ? 'simple' : 'detailed'));
  return button;
}

function syncPanelViews() {
  for (const button of document.querySelectorAll('[data-view-toggle]')) syncPanelButton(button);
  const mixed = Object.keys(panelViews.overrides).length > 0;
  for (const button of document.querySelectorAll('[data-global-view]')) {
    button.setAttribute('aria-pressed', String(!mixed && button.dataset.globalView === panelViews.base));
  }
  for (const status of document.querySelectorAll('[data-view-status]')) {
    status.hidden = !mixed;
    status.textContent = mixed ? 'Mixed' : '';
  }
  window.dispatchEvent(new Event('panelviewchange'));
}

function setupGlobalPanelViews() {
  for (const button of document.querySelectorAll('[data-global-view]')) {
    button.addEventListener('click', () => setPanelView(null, button.dataset.globalView));
  }
  syncPanelViews();
}

window.addEventListener('storage', event => {
  if (event.key !== panelViewPreference && event.key !== null) return;
  panelViews = readPanelViews();
  syncPanelViews();
});
