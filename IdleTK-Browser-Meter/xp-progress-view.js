const xpProgressDate = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeZone: 'UTC'});
const xpProgressPercent = new Intl.NumberFormat(undefined, {style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1});
let xpProgressGroups = new Map(), xpProgressRequest = 0;
let renderXpProgressDailyChart, renderXpProgressCaveChart;

function xpProgressNumberCell(row, value, className = '') {
  const cell = lineupElement(row, 'td', className, archiveNumber(value));
  if (Number.isFinite(value)) cell.title = format(value);
  return cell;
}

function showXpProgressTable(root, rows, byCave) {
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
    if (name === 'XP/hour change') header.title = 'Compared with the previous recorded day in this table for the same cave or daily total';
  }
  const body = lineupElement(table, 'tbody');
  for (const day of [...rows].reverse()) {
    const row = lineupElement(body, 'tr');
    const date = lineupElement(lineupElement(row, 'td'), 'time', '', xpProgressDate.format(new Date(day.day)));
    date.dateTime = day.day;
    if (day.estimated) lineupElement(date.parentElement, 'small', 'xpProgressEstimate', 'Estimated');
    if (byCave) lineupElement(row, 'td', '', day.label);
    const rate = xpProgressNumberCell(row, day.rate, 'xpProgressRate');
    if (peak && day.rate > 0) rate.style.setProperty('--xp-rate-width', 100 * day.rate / peak + '%');
    lineupElement(row, 'td', '', day.change === null ? '—' : xpProgressPercent.format(day.change));
    xpProgressNumberCell(row, day.xp);
    xpProgressNumberCell(row, day.maxMana);
    lineupElement(row, 'td', '', comparisonDuration(day.ms));
  }
}

function showXpProgressCaves() {
  const group = xpProgressGroups.get($('xpProgressAscension').value);
  const select = $('xpProgressCave'), selected = select.value;
  const labels = [...select.options].slice(1).map(option => option.value);
  const totals = selected ? new Map([...group.caves].filter(([, row]) => row.label === selected)) : group.caves;
  const rows = xpProgressRates(totals);
  renderXpProgressCaveChart(rows, labels);
  showXpProgressTable($('xpProgressCaves'), rows, true);
}

function latestXpProgressAscension(character) {
  return [...xpProgressGroups].find(([, group]) => group.character === character && group.ascension !== null);
}

function initialXpProgressSelection() {
  const first = xpProgressGroups.values().next().value;
  if (!first) return '';
  const latest = latestXpProgressAscension(first.character);
  const earlierKey = JSON.stringify([first.character, null]);
  const earlier = xpProgressGroups.get(earlierKey);
  const hasTrend = group => [...group.days.values()].filter(day => day.ms > 0).length > 1;
  return !latest || (earlier && hasTrend(earlier) && !hasTrend(latest[1])) ? earlierKey : latest[0];
}

function xpProgressDateRange(group) {
  const days = [...group.days.keys()].sort();
  return xpProgressDate.formatRange(new Date(days[0]), new Date(days.at(-1)));
}

function showXpProgress() {
  const group = xpProgressGroups.get($('xpProgressAscension').value);
  const status = $('xpProgressStatus');
  $('xpProgressFilters').hidden = $('xpProgressResults').hidden = !group;
  if (!group) {
    status.textContent = 'No level 99 captures yet. Connect the live meter while hunting at level 99 to start this history.';
    return;
  }
  const switchView = $('xpProgressSwitch');
  const earlierKey = JSON.stringify([group.character, null]);
  const earlier = xpProgressGroups.get(earlierKey);
  if (group.ascension === null) {
    const estimated = [...group.days.values()].some(day => day.estimated);
    status.textContent = 'Earlier level 99 captures with unknown ascension · ' + xpProgressDateRange(group) + '.' +
      (estimated ? ' Estimated days divide XP and recorded mana time at midnight in proportion to capture time.' : '');
    switchView.dataset.selection = latestXpProgressAscension(group.character)?.[0] ?? '';
    switchView.textContent = 'Latest ascension';
  } else {
    status.textContent = earlier ? 'Earlier captures available for ' + xpProgressDateRange(earlier) + '.' : '';
    switchView.dataset.selection = earlier ? earlierKey : '';
    switchView.textContent = 'Earlier captures';
  }
  switchView.hidden = !switchView.dataset.selection;
  const caves = list([...group.caves.values()].map(row => row.label));
  options($('xpProgressCave'), caves.map(label => [label, label]), 'All caves');
  const rows = xpProgressRates(group.days);
  renderXpProgressDailyChart(rows);
  const chartsHidden = $('xpProgressDailyChart').hidden;
  $('xpProgressCharts').hidden = chartsHidden;
  $('xpProgressChartNote').hidden = chartsHidden;
  showXpProgressTable($('xpProgressDaily'), rows, false);
  showXpProgressCaves();
}

async function refreshXpProgress() {
  if ($('xp-progress').hidden) return;
  const request = ++xpProgressRequest, groups = new Map();
  const status = $('xpProgressStatus');
  if (!xpProgressGroups.size) status.textContent = 'Reading level 99 captures…';
  try {
    await visitCompactEvidenceHunts(rows => collectXpProgress(groups, rows), {includeExcluded: true});
    if (request !== xpProgressRequest) return;
    const ordered = [...groups].sort(([, a], [, b]) => b.latest - a.latest || b.ascension - a.ascension);
    xpProgressGroups = new Map(ordered);
    const select = $('xpProgressAscension'), previous = select.value;
    options(select, ordered.map(([key, {character, ascension}]) =>
      [key, character + ' · ' + (ascension === null ? 'Earlier captures' : ascension === 0 ? 'Before first ascension' : 'Ascension ' + ascension)]));
    if (!groups.has(previous)) select.value = initialXpProgressSelection();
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
