'use strict';

const search = document.getElementById('filter');
const scenario = document.getElementById('model');
const manaOrder = document.getElementById('sort');
const results = document.getElementById('rows');
const statusLine = document.getElementById('status');
const formatNumber = {format: n => meterNumber(n, 0)};
const formatDelta = {format: n => (n > 0 ? '+' : '') + meterNumber(n * 1e6)};

function appendNote(details, text) {
  if (!text) return;
  const paragraph = document.createElement('p');
  paragraph.className = 'note';
  paragraph.textContent = text;
  details.append(paragraph);
}

function addEditionRow(table, edition, scenarioKey) {
  const row = table.insertRow();
  row.insertCell().textContent = edition.name;
  row.insertCell().textContent = edition.hand === 2 ? 'Removed' : 'Kept';
  for (const delta of edition.sc[scenarioKey]) {
    const cell = row.insertCell();
    cell.className = 'num';
    if (edition.eligible) {
      cell.textContent = formatDelta.format(delta);
      if (delta !== 0) cell.classList.add(delta > 0 ? 'up' : 'down');
    } else {
      cell.textContent = '100 Might required';
    }
  }

  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = edition.label || 'Equipment stats';
  details.append(summary);
  appendNote(details, edition.desc);
  appendNote(details, edition.note);
  const pools = edition.m.map(value => formatNumber.format(value)).join(' / ');
  appendNote(details, 'Equipped max mana at the three starting pools is ' + pools + '.');
  appendNote(details, 'Max vita is ' + formatNumber.format(edition.v) + '. Weapon Healing is ' + formatNumber.format(edition.healing) + '.');
  const direct = edition.direct.map(value => meterNumber(value * 1e6)).join(' / ');
  appendNote(details, 'Direct weapon damage in the central estimate is ' + direct + ' per minute.');
  if (!edition.eligible) appendNote(details, 'Sonia displayed 34 Might in this hunt.');
  row.insertCell().append(details);
}

function renderStudy() {
  const term = search.value.trim().toLowerCase();
  const scenarioKey = scenario.value;
  const manaIndex = Number(manaOrder.value);
  const matches = soniaWeaponEditions.filter(edition =>
    [edition.name, edition.label, edition.desc, edition.note].some(value => value.toLowerCase().includes(term))
  );
  matches.sort((a, b) => Number(b.eligible) - Number(a.eligible)
    || b.sc[scenarioKey][manaIndex] - a.sc[scenarioKey][manaIndex]
    || a.name.localeCompare(b.name));
  results.replaceChildren();
  for (const edition of matches) addEditionRow(results, edition, scenarioKey);
  statusLine.textContent = matches.length
    ? matches.length + ' of ' + soniaWeaponEditions.length + ' editions shown. Δ is the change in modeled party damage per minute versus Dark staff.'
    : 'No weapon editions match your search.';
}

search.addEventListener('input', renderStudy);
scenario.addEventListener('change', renderStudy);
manaOrder.addEventListener('change', renderStudy);
renderStudy();
