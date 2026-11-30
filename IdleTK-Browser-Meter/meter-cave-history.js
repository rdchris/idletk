async function readMeterCaveHistory(caveKey, currentId) {
  const recent = [];
  let best = null;
  await visitHuntSummaries((hunt, segments) => {
    if (!hunt.complete || hunt.excluded || hunt.id === currentId) return;
    const {locations} = huntArchiveContext(hunt, segments);
    if (locations.length !== 1 || locations[0].key !== caveKey) return;
    const ended = huntArchiveDate(hunt);
    if (!ended) return;
    const run = {id: hunt.id, ended, ms: hunt.ms, dps: hunt.sentryDps, xp: hunt.xp,
      xpBar: hunt.endXpBar, sentryMs: hunt.sentryMs};
    keepTopHunts(recent, run, completionHistoryLimit, newestHunt);
    if (Number.isFinite(run.dps) && (!best || run.dps > best.dps ||
        (run.dps === best.dps && newestHunt(run, best) < 0))) best = run;
  }, true, {includeExcluded: false});
  return {recent, best};
}

let meterCaveRequest = null;

function renderMeterCaveRows(request) {
  const {recent, best} = request.history;
  const rows = $('meterCaveRows');
  rows.replaceChildren();
  const note = $('meterCaveNote');
  note.hidden = !!best;
  note.textContent = recent.length ? 'No recorded Sentry DPS for an all-time best yet.' : 'No completed hunts in this cave yet.';
  function addRow(run, label, isBest = false) {
    const link = lineupElement(rows, 'a', 'meterCaveRow');
    link.href = 'archive.html#history/hunt/' + encodeURIComponent(run.id);
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectView('history', run.id);
    };
    if (isBest) link.classList.add('meterCaveBest');
    const heading = lineupElement(link, 'div', 'meterCaveHeading');
    lineupElement(heading, 'strong', '', label);
    lineupTime(heading, run.ended);
    const grid = lineupElement(link, 'div', 'metrics');
    const fields = {};
    for (const liveCell of $('meterMetrics').children) {
      const key = liveCell.querySelector('strong').id;
      const cell = lineupElement(grid, 'div');
      cell.title = liveCell.title;
      if (!run.xpBar && (key === 'xpRemaining' || key === 'xpFullTime')) cell.title = 'XP bar was not recorded for this hunt';
      lineupElement(cell, 'span', '', liveCell.querySelector('span').textContent);
      fields[key] = lineupElement(cell, 'strong');
    }
    renderMeterMetrics(key => fields[key], run);
  }
  recent.forEach((run, i) => addRow(run, i ? (i + 1) + ' hunts ago' : 'Last hunt'));
  if (best) addRow(best, 'All-time best', true);
  request.style = numberStyle.value;
}

function showMeterCaveHistory(hunt, side) {
  const panel = $('meterCaveHistory');
  const name = side === 'Outgoing' && !isPalaceRun(hunt) && exactRoomCave(hunt.room, hunt.cave);
  panel.hidden = !name;
  if (!name) { meterCaveRequest = null; return; }
  const cave = archiveCaveName(name), key = cave.toLowerCase();
  setText($('meterCaveTitle'), cave + ' · Hunt history');
  if (!panel.open) return;
  const currentId = $('hunt').value ? null : huntId;
  if (meterCaveRequest?.key === key && meterCaveRequest.currentId === currentId) {
    if (meterCaveRequest.history && meterCaveRequest.style !== numberStyle.value) renderMeterCaveRows(meterCaveRequest);
    return;
  }
  const request = meterCaveRequest = {key, cave, currentId};
  $('meterCaveRows').replaceChildren();
  const note = $('meterCaveNote');
  note.hidden = false;
  note.textContent = 'Loading hunt history…';
  readMeterCaveHistory(key, currentId).then(history => {
    if (meterCaveRequest !== request) return;
    request.history = history;
    if (panel.open) renderMeterCaveRows(request);
  }).catch(() => {
    if (meterCaveRequest !== request) return;
    note.textContent = 'Hunt history could not be loaded. ';
    const retry = lineupElement(note, 'button', '', 'Retry');
    retry.type = 'button';
    retry.onclick = refreshMeterCaveHistory;
  });
}

function refreshMeterCaveHistory() {
  meterCaveRequest = null;
  draw(true);
}
const meterCaveChanges = new BroadcastChannel(partyCheckpointChannel);
meterCaveChanges.onmessage = ({data}) => {
  if (data?.finished || (data?.changedHunts?.length && !Object.hasOwn(data, 'liveHunt'))) refreshMeterCaveHistory();
};
