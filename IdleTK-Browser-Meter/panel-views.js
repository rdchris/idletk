// One profile preference keeps the meter, its archive frame and separate windows in sync.
const panelViewPreference = 'ledger-panel-views';
const overviewViewKeys = ['damagePanel', 'xpRatePanel', 'xpBarPanel', 'huntTimePanel'];
const dashboardViewKeys = new Set([...overviewViewKeys, 'crafterTimers', 'lootPanel',
  'consumablesPanel', 'uptimePanel', 'legendaryPanel', 'combatPanel', 'autoSkillsPanel']);
const dashboardViewModes = [['simple', 'Normal'], ['detailed', 'Detailed'], ['minimal', 'Minimal']];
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
          (mode === 'simple' || mode === 'detailed' || (dashboardViewKeys.has(key) && mode === 'minimal'))));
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

function syncPanelButton(control) {
  const {panel, label, keys, choices} = panelViewBindings.get(control);
  const firstMode = effectivePanelView(keys[0]);
  const mode = keys.every(key => effectivePanelView(key) === firstMode) ? firstMode : 'mixed';
  const detailed = mode === 'detailed';
  if (choices) pressChoice(control, mode);
  else {
    control.textContent = detailed ? 'Less' : 'Details';
    control.setAttribute('aria-label', (detailed ? 'Show summary for ' : 'Show details for ') + label);
    control.setAttribute('aria-expanded', String(detailed));
  }
  if (!panel) return;
  const panelMode = choices ? mode : detailed ? 'detailed' : 'simple';
  const changed = panel.dataset.viewMode !== panelMode;
  panel.dataset.viewMode = panelMode;
  panel.toggleAttribute('data-simple', !detailed);
  if (detailed && changed) {
    for (const disclosure of panel.querySelectorAll(':scope > details[data-view-open]')) {
      disclosure.open = panel.id === 'legendaryPanel' ||
        localStorage.getItem('ledger-disclosure-' + disclosure.id) !== 'closed';
    }
  }
}

function bindPanelView(panel, label, {controls = panel?.id, keys = [panel?.id]} = {}) {
  const choices = keys.every(key => dashboardViewKeys.has(key));
  const control = document.createElement(choices ? 'div' : 'button');
  control.setAttribute('data-view-toggle', '');
  if (panel) panel.setAttribute('data-view-panel', '');
  if (choices) {
    control.className = 'choiceButtons dashboardViewModes';
    control.setAttribute('role', 'group');
    control.setAttribute('aria-label', label + ' view');
    for (const [mode, name] of dashboardViewModes) {
      const button = choiceButton(mode, name);
      button.setAttribute('aria-controls', controls);
      control.append(button);
    }
    bindChoiceButtons(control, mode => setPanelView(keys, mode));
  } else {
    control.type = 'button';
    control.className = 'panelViewMode';
    if (controls) control.setAttribute('aria-controls', controls);
    control.addEventListener('click', () => setPanelView(keys,
      keys.every(key => effectivePanelView(key) === 'detailed') ? 'simple' : 'detailed'));
  }
  panelViewBindings.set(control, {panel, label, keys, choices});
  syncPanelButton(control);
  for (const disclosure of panel?.querySelectorAll(':scope > details[data-view-open]') || []) {
    disclosure.addEventListener('toggle', () => {
      if (panel.id !== 'legendaryPanel' && panel.dataset.viewMode === 'detailed') {
        localStorage.setItem('ledger-disclosure-' + disclosure.id, disclosure.open ? 'open' : 'closed');
      }
    });
  }
  return control;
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
