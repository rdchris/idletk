function setupBestHuntFilters(onChange) {
  const cave = $('bestHuntCave'), party = $('bestHuntParty'), status = $('bestHuntRange');
  const activeFilters = $('bestHuntActiveFilters'), basis = $('huntBasis'), charms = $('rankIncludeCharms');
  const stats = ['mana', 'vita'].map(stat => ({stat, mode:$(stat + 'RangeMode'), custom:$(stat + 'RangeCustom'),
    target:$(stat + 'RangeTarget'), tolerance:$(stat + 'RangeTolerance')}));
  const integers = new Intl.NumberFormat(undefined, {maximumFractionDigits:0});
  const number = value => value >= 1e6 ? meterNumber(value) : integers.format(value);
  const partyLabel = value => value === 'clan' ? 'Clan hunt' : value === '1' ? 'Solo' : value + '-person';
  const defaultCave = 'Dragon 6';
  let contexts = [], fallback = null, reference = null;

  function options(select, any, choices, field, label = value => value) {
    const current = select.value;
    const value = reference?.[field];
    const source = reference && reference !== fallback ? 'Latest live' : 'Last recorded';
    const latest = value ? source + ' · ' + label(value) : 'Latest live · ' + any.toLowerCase();
    // Keep the manual choice available if the latest capture or archive contents change.
    const previous = select.selectedOptions[0];
    if (current !== 'latest' && current !== '' && !choices.has(current) && previous) choices.set(current, previous.textContent);
    const entries = [['', any], ['latest', latest], ...choices];
    if (select.options.length === entries.length && entries.every(([key, text], index) =>
      select.options[index].value === key && select.options[index].textContent === text)) return;
    select.replaceChildren(...entries.map(([key, text]) => new Option(text, key)));
    select.value = current;
  }

  function updateReference() {
    let live;
    try { live = JSON.parse(localStorage.getItem(bestHuntReferenceKey)); } catch {}
    reference = live?.cave ? live : fallback;
    const source = reference === fallback ? 'last recorded hunt' : 'latest live hunt';
    const pool = value => bestHuntPool(value) ? number(value) : 'unrecorded';
    $('bestHuntPlayerStats').textContent = reference
      ? 'Your stats (' + source + ') · Max mana ' + pool(reference.mana) + ' · Max vita ' + pool(reference.vita)
      : 'Your stats · No recorded hunt setup yet.';
    const caves = new Map([[defaultCave.toLowerCase(), defaultCave]]), parties = new Map();
    for (const context of contexts) {
      if (context.cave) caves.set(context.cave.toLowerCase(), context.cave);
      if (context.party) parties.set(context.party, partyLabel(context.party));
    }
    if (reference?.cave) caves.set(reference.cave.toLowerCase(), reference.cave);
    if (reference?.party) parties.set(reference.party, partyLabel(reference.party));
    const sorted = choices => new Map([...choices].sort((a, b) => a[1].localeCompare(b[1], undefined, {numeric:true})));
    options(cave, 'All caves', sorted(caves), 'cave');
    options(party, 'All party types', sorted(parties), 'party', partyLabel);
  }

  function read() {
    const filters = {
      cave:cave.value === 'latest' ? (reference?.cave ?? '').toLowerCase() : cave.value,
      party:party.value === 'latest' ? reference?.party : party.value
    };
    const messages = [];
    for (const {stat, mode, custom, target, tolerance} of stats) {
      const customMode = mode.value === 'custom';
      custom.hidden = !customMode;
      const observed = reference?.[stat];
      target.placeholder = observed ? String(observed) : 'Enter max ' + stat;
      if (mode.value === 'any') continue;
      const manual = customMode && (target.value !== '' || target.validity.badInput);
      const center = manual ? target.valueAsNumber : observed;
      const percentage = customMode ? tolerance.valueAsNumber : Number(mode.value);
      if (!bestHuntPool(center) || (manual && !target.validity.valid) || (customMode && !tolerance.validity.valid) ||
          !Number.isFinite(percentage)) {
        messages.push((!manual && !observed ? 'Set a custom max ' + stat + ' target or select Any.' :
          'Enter a positive max ' + stat + ' target and a tolerance from 0 to 100%.'));
        // An unavailable reference must not silently expand a requested range.
        filters[stat] = {low:Infinity, high:-Infinity};
        continue;
      }
      const margin = center * percentage / 100;
      const low = center - margin, high = center + margin;
      filters[stat] = {low, high};
      messages.push('Max ' + stat + ' ' + number(Math.ceil(low)) + '–' +
        number(Math.floor(high)) + ' · ' + (manual ? 'target ' : 'reference ') + number(center));
    }
    const advanced = [party.value, filters.mana, filters.vita,
      !$('huntScoreOptions').hidden && basis.value === 'mana' && $('huntMetric').value !== 'sentryMs',
      !$('huntScoreOptions').hidden && charms.checked === false].filter(Boolean).length;
    activeFilters.textContent = advanced ? '(' + advanced + ' active)' : '';
    activeFilters.hidden = !advanced;
    if (contexts.length) {
      const matching = contexts.filter(context => matchesBestHunt(context, filters)).length;
      messages.push(matching + ' of ' + contexts.length + ' archived captures match the filters before ranking.');
    }
    status.textContent = messages.join('  •  ');
    status.hidden = !messages.length;
    return filters;
  }

  function change() {
    read();
    onChange();
  }
  $('bestHuntFilters').addEventListener('change', event => {
    if (['huntMetric', 'huntBasis', 'rankIncludeCharms'].includes(event?.target?.id)) {
      read();
      return;
    }
    change();
  });
  function reset(scope) {
    cave.value = party.value = scope;
    for (const {mode, target, tolerance} of stats) {
      mode.value = 'any';
      target.value = '';
      tolerance.value = '10';
    }
    change();
  }
  $('bestHuntReset').onclick = () => reset('');
  $('bestHuntUseLatest').onclick = () => reset('latest');
  window.addEventListener('storage', event => {
    if (event.key !== bestHuntReferenceKey) return;
    updateReference();
    change();
  });
  function setRecords(next) {
    contexts = next;
    fallback = next.reduce((latest, context) => context.latest && (!latest || context.latest.date > latest.date ||
      (context.latest.date === latest.date && context.latest.offset > latest.offset)) ? context.latest : latest, null);
    updateReference();
    read();
  }
  updateReference();
  cave.value = defaultCave.toLowerCase();
  read();
  return {read, setRecords};
}
