async function readMeterCaveHistory(caveKey, currentId) {
  const recent = [];
  let best = null;
  await visitHuntSummaries((hunt, segments) => {
    if (!hunt.complete || hunt.excluded || hunt.id === currentId) return;
    const {locations} = huntArchiveContext(hunt, segments);
    if (locations.length !== 1 || locations[0].key !== caveKey) return;
    const ended = huntArchiveDate(hunt);
    if (!ended) return;
    const run = {id: hunt.id, ended, ms: hunt.ms, dps: hunt.sentryDps};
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
  $('meterCaveColumns').hidden = !recent.length;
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
    lineupElement(link, 'span', '', label);
    lineupTime(link, run.ended);
    lineupElement(link, 'span', 'meterCaveDuration', duration(run.ms));
    const dps = lineupElement(link, 'strong');
    setNumber(dps, run.dps);
    if (!Number.isFinite(run.dps)) dps.title = 'Sentry DPS unavailable';
    link.setAttribute('aria-label', label + ', ' + request.cave + ', ' + huntDateFormat.format(run.ended) +
      ', ' + (Number.isFinite(run.dps) ? fmt.format(run.dps) + ' Party Sentry DPS' : dps.title) + '. Open hunt in archive');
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
  $('meterCaveColumns').hidden = true;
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
