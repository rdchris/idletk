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
    ['Totem altars', [
      ["baekho-altar", "Baekho", "Vale · Baekho Altar"],
      ["chung-ryong-altar", "Chung Ryong", "Vale · Chung Ryong Altar"],
      ["hyun-moo-altar", "Hyun Moo", "Vale · Hyun Moo Altar"],
      ["ju-jak-altar", "Ju Jak", "Vale · Ju Jak Altar"],
    ]],
    ['Clan gardens', [
      ["bear-garden", "Bear Clan", "Bear Clan Garden"],
      ["oceana-garden", "Oceana Clan", "Oceana Clan Garden"],
      ["phoenix-garden", "Phoenix Clan", "Phoenix Clan Garden"],
      ["tiger-garden", "Tiger Clan", "Tiger Clan Garden"],
    ]],
    ['Subpath homes', [
      ["druid-grove", "Druid", "Sacred Grove"],
      ["diviner-hall", "Diviner", "Tao te Ching"],
      ["geomancer-cave", "Geomancer", "Geomancer’s Cave"],
      ["muse-islets", "Muse", "Islets · Muse Gardens"],
      ["ranger-paradise", "Ranger", "Ranger’s Paradise"],
    ]],
  ];
  const themesById = new Map(groups.flatMap(([, themes]) => themes.map(theme => [theme[0], theme])));
  const root = document.documentElement;
  let picker;
  let currentTheme;

  function applyTheme(id) {
    currentTheme = themesById.has(id) ? id : 'default';
    if (currentTheme === 'default') {
      delete root.dataset.poetTheme;
      root.style.removeProperty('--theme-art');
    } else {
      root.dataset.poetTheme = currentTheme;
      root.style.setProperty('--theme-art', `url("icons/themes/${currentTheme}.png")`);
    }
    const place = themesById.get(currentTheme)?.[2];
    root.toggleAttribute('data-theme-scene', Boolean(place));
    if (place) root.style.setProperty('--theme-scene', `url("icons/themes/${currentTheme}.webp")`);
    else root.style.removeProperty('--theme-scene');
    if (picker) {
      picker.value = currentTheme;
      const preview = document.getElementById('themeLandscape');
      if (preview) {
        preview.hidden = !place;
        const landscape = preview.querySelector('img');
        if (place) landscape.src = 'icons/themes/' + currentTheme + '.webp';
        else landscape.removeAttribute('src');
        preview.querySelector('figcaption').textContent = place || '';
      }
    }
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
    applyTheme(currentTheme);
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
