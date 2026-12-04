(() => {
  const preference = 'ledger-theme';
  const groups = [
    ['Classic client', [
      ['classic-walnut', 'Classic Walnut'],
      ['bronze-parchment', 'Bronze Parchment'],
    ]],
    ['Kingdoms and landmarks', [
      ['kugnae-vermilion', 'Kugnae Vermilion'],
      ['buya-celadon', 'Buya Celadon'],
      ['nagnang-iron', 'Nagnang Iron'],
      ['vale-moss', 'Vale Moss'],
      ['moonlit-shrine', 'Moonlit Shrine'],
      ['seaside-harbor', 'Seaside Harbor'],
      ['sun-temple', 'Sun Temple'],
    ]],
    ['Storybook and seasonal', [
      ['poets-ink', 'Poet’s Ink'],
      ['harvest-market', 'Harvest Market'],
      ['winter-courtyard', 'Winter Courtyard'],
      ['peach-blossom', 'Peach Blossom'],
      ['white-tiger', 'White Tiger'],
      ['storm-gate', 'Storm Gate'],
    ]],
  ];
  const themeIds = new Set(groups.flatMap(([, themes]) => themes.map(([id]) => id)));
  const root = document.documentElement;
  let picker;
  let currentTheme;

  function applyTheme(id) {
    currentTheme = themeIds.has(id) ? id : 'default';
    if (currentTheme === 'default') {
      delete root.dataset.poetTheme;
      root.style.removeProperty('--theme-art');
    } else {
      root.dataset.poetTheme = currentTheme;
      root.style.setProperty('--theme-art', `url("icons/themes/${currentTheme}.png")`);
    }
    if (picker) picker.value = currentTheme;
  }

  function restoreTheme() {
    try {
      applyTheme(localStorage.getItem(preference));
    } catch {
      applyTheme('default');
    }
  }

  restoreTheme();
  window.addEventListener('storage', event => {
    if (event.key === preference || event.key === null) restoreTheme();
  });

  document.addEventListener('DOMContentLoaded', () => {
    picker = document.querySelector('[data-theme-picker]');
    if (!picker) return;

    for (const [name, themes] of groups) {
      const group = document.createElement('optgroup');
      group.label = name;
      for (const [id, label] of themes) group.append(new Option(label, id));
      picker.append(group);
    }
    picker.value = currentTheme;
    picker.addEventListener('change', () => {
      applyTheme(picker.value);
      try {
        localStorage.setItem(preference, currentTheme);
      } catch {
        // The theme still works for this page when storage is unavailable.
      }
    });
    picker.closest('label').hidden = false;
  }, { once: true });
})();
