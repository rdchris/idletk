// One profile preference keeps the meter, its archive frame and separate windows in sync.
const panelViewPreference = 'ledger-panel-views';
const overviewViewKeys = ['damagePanel', 'xpRatePanel', 'xpBarPanel', 'huntTimePanel'];
const dashboardViewKeys = new Set(['huntResults', 'crafterTimers', 'lootPanel',
  'consumablesPanel', 'legendaryPanel', 'uptimePanel', 'combatPanel', 'autoSkillsPanel', 'cooldownPanel']);
const dashboardViewModes = [['detailed', 'Detailed'], ['simple', 'Normal'], ['minimal', 'Minimal']];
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
      // Older versions stored the section choice separately on each metric card.
      if (!Object.hasOwn(saved.overrides ?? {}, 'huntResults')) {
        const modes = overviewViewKeys.map(key => saved.overrides?.[key] ?? saved.base);
        if (modes.every(mode => mode === modes[0]) && ['detailed', 'simple', 'minimal'].includes(modes[0]) && modes[0] !== saved.base) {
          overrides.huntResults = modes[0];
        }
      }
      for (const key of overviewViewKeys) delete overrides[key];
      const active = ['custom', 'detailed', 'simple'].includes(saved.active) ? saved.active :
        Object.keys(overrides).length ? 'custom' : saved.base;
      return {active, base: saved.base, overrides};
    }
  } catch {}
  const legacy = new Map([
    ['huntDashboard', ['huntResults']],
    ...['crafterTimers', 'lootPanel', 'consumablesPanel', 'legendaryPanel', 'combatPanel']
      .map(key => [key, [key]])
  ]);
  const overrides = {};
  for (const [key, panels] of legacy) {
    if (localStorage.getItem('ledger-simple-' + key) === 'false') {
      for (const panel of panels) overrides[panel] = 'detailed';
    }
  }
  return {active: Object.keys(overrides).length ? 'custom' : 'simple', base: 'simple', overrides};
}

let panelViews = readPanelViews();

function effectivePanelView(key) {
  if (panelViews.active !== 'custom') return defaultPanelView(key, panelViews.active);
  return Object.hasOwn(panelViews.overrides, key) ?
    panelViews.overrides[key] : defaultPanelView(key, panelViews.base);
}

function setPanelView(keys, mode) {
  // Re-read before changing a widget so a recent choice in another window is included.
  const saved = readPanelViews();
  if (!keys) return savePanelViews({...saved, active: mode});
  if (saved.active !== 'custom') {
    if (keys.every(key => defaultPanelView(key, saved.active) === mode)) return;
    // A new panel edit customizes the layout currently on screen.
    saved.base = saved.active;
    saved.overrides = {};
    saved.active = 'custom';
  }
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
  const {panels, label, keys, choices} = panelViewBindings.get(control);
  const firstMode = effectivePanelView(keys[0]);
  const mode = keys.every(key => effectivePanelView(key) === firstMode) ? firstMode : 'mixed';
  const detailed = mode === 'detailed';
  if (choices) pressChoice(control, mode);
  else {
    control.textContent = detailed ? 'Less' : 'Details';
    control.setAttribute('aria-label', (detailed ? 'Show summary for ' : 'Show details for ') + label);
    control.setAttribute('aria-expanded', String(detailed));
  }
  for (const panel of panels) applyPanelMode(panel, choices ? mode : detailed ? 'detailed' : 'simple');
}

function applyPanelMode(panel, panelMode) {
  const detailed = panelMode === 'detailed';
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

function bindPanelView(panel, label, {controls = panel?.id, keys = [panel?.id], children = []} = {}) {
  const choices = keys.every(key => dashboardViewKeys.has(key));
  const control = document.createElement(choices ? 'div' : 'button');
  control.setAttribute('data-view-toggle', '');
  const panels = panel ? [panel, ...children] : [];
  for (const target of panels) target.setAttribute('data-view-panel', '');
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
  panelViewBindings.set(control, {panels, label, keys, choices});
  syncPanelButton(control);
  for (const panel of panels) {
    for (const disclosure of panel.querySelectorAll(':scope > details[data-view-open]')) {
      disclosure.addEventListener('toggle', () => {
        if (panel.id !== 'legendaryPanel' && panel.dataset.viewMode === 'detailed') {
          localStorage.setItem('ledger-disclosure-' + disclosure.id, disclosure.open ? 'open' : 'closed');
        }
      });
    }
  }
  return control;
}

function syncPanelViews() {
  for (const button of document.querySelectorAll('[data-view-toggle]')) syncPanelButton(button);
  for (const button of document.querySelectorAll('[data-global-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.globalView === panelViews.active));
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
