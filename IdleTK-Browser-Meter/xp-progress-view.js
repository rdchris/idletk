const xpProgressDate = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'});
const xpProgressPercent = new Intl.NumberFormat(undefined, {style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1});
let xpProgressViews = new Map(), xpProgressRequest = 0;
let renderXpProgressDailyChart, renderXpProgressCaveChart;

function xpProgressNumberCell(row, value, className = '') {
  const cell = lineupElement(row, 'td', className, archiveNumber(value));
  if (Number.isFinite(value)) cell.title = format(value);
  return cell;
}

function showXpProgressTable(root, rows, byCave, showAscension) {
  const peak = rows.reduce((max, row) => Math.max(max, row.rate ?? 0), 0);
  root.replaceChildren();
  const wrap = lineupElement(root, 'div', 'tablewrap');
  wrap.tabIndex = 0;
  const table = lineupElement(wrap, 'table');
  const label = byCave ? 'Daily cave comparison' : 'Daily totals';
  wrap.setAttribute('aria-label', label);
  table.setAttribute('aria-label', label);
  const head = lineupElement(lineupElement(table, 'thead'), 'tr');
  const columns = ['Date', ...(byCave ? ['Cave'] : []), 'XP/hour', 'XP/hour change', 'Total kill XP', 'Avg max mana', 'Capture time'];
  for (const name of columns) {
    const header = lineupElement(head, 'th', '', name);
    header.scope = 'col';
    if (name === 'XP/hour change') header.title = 'Compared with the previous recorded day for the same ascension and, in the cave table, the same cave';
  }
  const body = lineupElement(table, 'tbody');
  for (const day of [...rows].reverse()) {
    const row = lineupElement(body, 'tr');
    const dateCell = lineupElement(row, 'td');
    const date = lineupElement(dateCell, 'time', '', xpProgressDate.format(new Date(day.day)));
    date.dateTime = day.day;
    if (showAscension) lineupElement(dateCell, 'small', 'xpProgressEstimate', xpProgressAscensionName(day.ascension));
    if (day.estimated) lineupElement(dateCell, 'small', 'xpProgressEstimate', 'Estimated');
    if (byCave) lineupElement(row, 'td', '', day.label);
    const rate = xpProgressNumberCell(row, day.rate, 'xpProgressRate');
    if (peak && day.rate > 0) rate.style.setProperty('--xp-rate-width', 100 * day.rate / peak + '%');
    lineupElement(row, 'td', '', day.change === null ? '—' : xpProgressPercent.format(day.change));
    xpProgressNumberCell(row, day.xp);
    xpProgressNumberCell(row, day.maxMana);
    lineupElement(row, 'td', '', comparisonDuration(day.ms));
  }
}

function xpProgressAscensionName(ascension) {
  if (ascension === null) return 'Earlier captures';
  return ascension === 0 ? 'Before first ascension' : 'Ascension ' + ascension;
}

function xpProgressAllDaysKey(character) {
  return JSON.stringify([character, 'all']);
}

function buildXpProgressViews(groups) {
  const characters = new Map(), views = new Map();
  const ordered = [...groups].sort(([, a], [, b]) => b.latest - a.latest || b.ascension - a.ascension);
  for (const [key, group] of ordered) {
    if (!characters.has(group.character)) characters.set(group.character, []);
    characters.get(group.character).push([key, group]);
  }
  for (const [character, ascensions] of characters) {
    views.set(xpProgressAllDaysKey(character), {character, name: 'All recorded days', all: true,
      groups: ascensions.map(([, group]) => group)});
    for (const [key, group] of ascensions) {
      views.set(key, {character, name: xpProgressAscensionName(group.ascension), all: false, groups: [group]});
    }
  }
  return views;
}

function xpProgressViewRates(view, field) {
  // Calculate changes within each ascension before putting its rows on the same dates as other ascensions.
  return view.groups.flatMap(group => xpProgressRates(group[field]).map(row => ({...row, ascension: group.ascension})))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.ascension ?? -1) - (b.ascension ?? -1) ||
      (a.label || '').localeCompare(b.label || '', undefined, {numeric: true}));
}

function showXpProgressCaves() {
  const view = xpProgressViews.get($('xpProgressAscension').value);
  const selected = $('xpProgressCave').value;
  const allRows = xpProgressViewRates(view, 'caves');
  const rows = selected ? allRows.filter(row => row.label === selected) : allRows;
  const labelFor = row => view.all ? row.label + ' · ' + xpProgressAscensionName(row.ascension) : row.label;
  renderXpProgressCaveChart(rows, list(allRows.map(labelFor)), labelFor);
  showXpProgressTable($('xpProgressCaves'), rows, true, view.all);
}

function showXpProgress() {
  const view = xpProgressViews.get($('xpProgressAscension').value);
  const status = $('xpProgressStatus');
  $('xpProgressFilters').hidden = $('xpProgressResults').hidden = !view;
  if (!view) {
    status.textContent = 'No level 99 captures yet. Connect the live meter while hunting at level 99 to start this history.';
    return;
  }
  const rows = xpProgressViewRates(view, 'days');
  const dates = [...new Set(rows.map(row => row.day))];
  const range = xpProgressDate.formatRange(new Date(dates[0]), new Date(dates.at(-1)));
  status.textContent = dates.length + (dates.length === 1 ? ' recorded day' : ' recorded days') + ' · ' + range + '.' +
    (view.groups.some(group => group.ascension === null) ? ' Earlier captures have unknown ascension.' : '') +
    (rows.some(row => row.estimated) ? ' Estimated days divide XP and recorded mana time at midnight in proportion to capture time.' : '');

  const switchView = $('xpProgressSwitch');
  const alternate = view.all ? JSON.stringify([view.character, null]) : xpProgressAllDaysKey(view.character);
  switchView.dataset.selection = alternate;
  switchView.textContent = view.all ? 'Earlier captures' : 'All recorded days';
  switchView.hidden = !xpProgressViews.has(alternate);
  const caves = list(view.groups.flatMap(group => [...group.caves.values()].map(row => row.label)));
  options($('xpProgressCave'), caves.map(label => [label, label]), 'All caves');
  if (view.all) {
    const names = view.groups.map(group => xpProgressAscensionName(group.ascension));
    renderXpProgressDailyChart(rows, names, row => xpProgressAscensionName(row.ascension));
  } else renderXpProgressDailyChart(rows);
  const chartsHidden = $('xpProgressDailyChart').hidden;
  $('xpProgressCharts').hidden = chartsHidden;
  $('xpProgressChartNote').hidden = chartsHidden;
  showXpProgressTable($('xpProgressDaily'), rows, false, view.all);
  showXpProgressCaves();
}

async function refreshXpProgress() {
  if ($('xp-progress').hidden) return;
  const request = ++xpProgressRequest, groups = new Map();
  const status = $('xpProgressStatus');
  if (!xpProgressViews.size) status.textContent = 'Reading level 99 captures…';
  try {
    await visitCompactEvidenceHunts(rows => collectXpProgress(groups, rows), {includeExcluded: true});
    if (request !== xpProgressRequest) return;
    xpProgressViews = buildXpProgressViews(groups);
    options($('xpProgressAscension'), [...xpProgressViews].map(([key, {character, name}]) => [key, character + ' · ' + name]));
    showXpProgress();
  } catch (error) {
    if (request === xpProgressRequest) status.textContent = 'XP progress could not be loaded. ' + error.message;
  }
}

function setupXpProgress() {
  renderXpProgressDailyChart = createXpProgressChart($('xpProgressDailyChart'));
  renderXpProgressCaveChart = createXpProgressChart($('xpProgressCaveChart'));
  $('xpProgressAscension').onchange = showXpProgress;
  $('xpProgressCave').onchange = showXpProgressCaves;
  $('xpProgressSwitch').onclick = event => {
    $('xpProgressAscension').value = event.currentTarget.dataset.selection;
    showXpProgress();
  };
  $('refresh').addEventListener('click', refreshXpProgress);
  archiveCheckpoints.addEventListener('message', ({data}) => {
    if (data?.changedHunts?.length) refreshXpProgress();
  });
}
