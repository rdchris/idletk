(() => {
  const ribbon = document.getElementById('trialRibbon');
  const panel = document.getElementById('loadout-trials');
  const updateComparison = panel ? createCompositionComparison() : null;
  const recap = document.getElementById('trialRecap');
  const progress = document.getElementById('trialProgress');
  const title = document.getElementById('trialNotice');
  const compact = new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
  const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const fmt = value => Number.isFinite(value) ? compact.format(value) : '—';
  let index = {groups:new Map(), latest:new Map()}, lastRender, request = 0;
  let available = false;

  function drawRecap() {
    if (!recap) return;
    const hash = location.hash.slice(1).split('/');
    const hunt = hash[0] === 'recent-hunts' && hash[1] ? decodeURIComponent(hash[1]) : null;
    const sets = [...index.groups.values()];
    const group = hunt ? sets.find(g => g.samples.some(sample => sample.id === hunt)) : sets[0];
    recap.hidden = !group;
    if (!group) return;
    let text = group.samples.length+'/5 matching hunts';
    if (group.measured === loadoutWindow && group.matches === loadoutWindow) text += ' · Five-hunt sample complete';
    if (Number.isFinite(group.mean)) text += ' · Mean '+fmt(group.mean)+' party Sentry DMG/min';
    const other = sets.find(g => compositionScope(g) === compositionScope(group) && g.key !== group.key &&
      g.samples.length === loadoutWindow && Number.isFinite(g.mean));
    if (group.samples.length === loadoutWindow && Number.isFinite(group.mean) && other) {
      const diff = group.mean-other.mean, sign = diff>0 ? '+' : '';
      text += ' · '+sign+fmt(diff)+' DMG/min'+(other.mean ? ' ('+sign+(100*diff/other.mean).toFixed(1)+'%)' : '')+
        ' versus the last other setup with five hunts';
    }
    recap.querySelector('p').textContent = text;
  }
  function renderPanel() {
    if (available && panel && !panel.hidden) updateComparison(index.groups);
  }
  function drawRibbon() {
    if (!ribbon) return;
    const live = typeof ready !== 'undefined' && ready && activeCave;
    const state = live && liveTrial?.id === huntId ? liveTrial : null;
    const last = index.latest.get(state?.player) ?? (!live ? index.latest.values().next().value : null);
    const key = live ? state?.current?.key : last?.key;
    const group = index.groups.get(key);
    const count = group?.samples.length ?? 0, streak = key && last?.key === key ? last.streak : 0;
    let text = count+'/5 · '+streak+' in a row';
    if (!available) text = 'Reading archive…';
    else if (live && !key) text = 'Reading setup…';
    if (state?.invalid) text += ' · Hunt excluded';
    if (count && Number.isFinite(group.mean)) ribbon.title = 'Mean '+fmt(group.mean)+' party Sentry DMG/min. Open Party composition comparison.';
    else ribbon.title = 'Open Party composition comparison';
    if (text !== lastRender) {progress.textContent = text; lastRender = text}
    // Keep the milestone visible after automatic navigation to Recent hunts.
    const newest = [...index.groups.values()].find(g => g.player === (state?.player ?? group?.player));
    const notice = newest?.matches === loadoutWindow && newest.measured === loadoutWindow && last?.key === newest.key &&
      (!live || key === newest.key) ? 'Five-hunt sample complete' : '';
    if (title.textContent !== notice) title.textContent = notice;
    title.hidden = !notice;
  }
  async function refresh() {
    const token = ++request;
    try {
      let rows;
      await transact('huntRevisions','readonly',store => {
        const read = store.getAll(); read.onsuccess = () => {rows = read.result};
      });
      if (token !== request) return;
      index = rollingLoadouts(rows,typeof hideOverkill !== 'undefined' && hideOverkill);
      available = true; renderPanel(); drawRibbon(); drawRecap();
    } catch {
      if (token !== request) return;
      if (panel) { $('compositionStatus').hidden=false; $('compositionStatus').textContent='Composition samples could not be read.'; }
      if (progress) progress.textContent = 'Archive unavailable';
    }
  }
  if (ribbon) {
    ribbon.addEventListener('click',() => selectView('loadout-trials'));
    setInterval(drawRibbon,1000);
  }
  const changes = new BroadcastChannel(partyCheckpointChannel);
  changes.onmessage = ({data}) => {
    if (data?.finished || data?.liveHunt === undefined) refresh();
  };
  window.addEventListener('storage',event => {
    if (event.key === 'ledger-hide-overkill' || event.key === null) refresh();
  });
  if (panel) window.addEventListener('hashchange',() => {renderPanel(); drawRecap()});
  refresh();
})();

