(() => {
  const ribbon = document.getElementById('trialRibbon');
  const panel = document.getElementById('trialResults');
  const recap = document.getElementById('trialRecap');
  const progress = document.getElementById('trialProgress');
  const title = document.getElementById('trialNotice');
  const compact = new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:2});
  const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const fmt = value => Number.isFinite(value) ? compact.format(value) : '—';
  const name = value => rankWeapon(String(value)).label;
  let index = {groups:new Map(), latest:new Map()}, lastRender, request = 0;
  let available = false;

  function element(parent, tag, value) {
    const el = document.createElement(tag);
    if (value !== undefined) el.textContent = value;
    parent.append(el);
    return el;
  }
  function gearDetails(cell, group) {
    const {gear} = group, details = element(cell,'details');
    const held = gear.equipped.find(([slot]) => slot === '0');
    const weapons = [gear.player+' · '+name(held?.[1] ?? 'Unarmed'),
      ...gear.recruits.map(([actor,weapon]) => actor+' · '+name(weapon))];
    element(details,'summary',weapons.join(' / '));
    const list = element(details,'ul');
    function piece(label,id,work) {
      element(list,'li',label+' · '+name(id)+(work && Object.keys(work).length ? ' · '+JSON.stringify(work) : ''));
    }
    for (const [slot,id,work] of gear.equipped) piece(gear.player+' slot '+slot,id,work);
    for (const [id,work] of gear.bag) piece('Bag',id,work);
    for (const [actor,,equipment] of gear.recruits) {
      for (const [slot,id] of Object.entries(equipment)) {
        const label = typeof id === 'string' ? id : id?.framePrefix ?? id?.family;
        if (label) piece(actor+' '+slot,label);
      }
    }
    element(list,'li','Equipped mana '+fmt(gear.mana)+' · Vita '+fmt(gear.vita));
    const sampleList = element(details,'ol');
    for (const sample of group.samples) {
      const row = element(sampleList,'li'), link = element(row,'a',date.format(sample.ended));
      link.href = '#history/hunt/'+encodeURIComponent(sample.id);
      row.append(' · '+fmt(sample.rate)+' DMG/min');
    }
  }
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
    const other = sets.find(g => g.conditions === group.conditions && g.key !== group.key &&
      g.samples.length === loadoutWindow && Number.isFinite(g.mean));
    if (group.samples.length === loadoutWindow && Number.isFinite(group.mean) && other) {
      const diff = group.mean-other.mean, sign = diff>0 ? '+' : '';
      text += ' · '+sign+fmt(diff)+' DMG/min'+(other.mean ? ' ('+sign+(100*diff/other.mean).toFixed(1)+'%)' : '')+
        ' versus the last other setup with five hunts';
    }
    recap.querySelector('p').textContent = text;
  }
  function renderPanel() {
    if (!panel || document.getElementById('loadout-trials').hidden) return;
    panel.replaceChildren();
    const sets = [...index.groups.values()];
    if (!sets.length) {
      element(panel,'p',available ? 'Waiting for the first completed hunt with a verified setup and over one minute in a Sentry Room.' : 'Reading hunt samples…');
      return;
    }
    const contexts = Map.groupBy(sets, group => group.conditions);
    for (const matching of contexts.values()) {
      const latest = matching[0], box = element(panel,'section');
      element(box,'h3',latest.cave+' · '+latest.gear.mode+' · '+latest.player);
      const party = latest.gear.build.at(-1);
      if (party.length) element(box,'p',party.map(([actor,,skills]) =>
        actor+' · '+skills.filter(([, , disabled]) => !disabled).map(([id]) => name(id)).join(' / ')).join('  ·  '));
      const baseline = matching.find(g => g.samples.length === loadoutWindow && Number.isFinite(g.mean));
      const wrap = element(box,'div'); wrap.className = 'tablewrap';
      const table = element(wrap,'table');
      const head = table.createTHead().insertRow();
      for (const label of ['Gear setup','Hunts','Mean DMG/min','Median','Low–high','Change from baseline'])
        element(head,'th',label).scope = 'col';
      const body = table.createTBody();
      for (const group of matching) {
        const row = body.insertRow();
        gearDetails(row.insertCell(),group);
        row.insertCell().textContent = group.samples.length+'/5'+(group.measured < group.samples.length ? ' · '+group.measured+' measured' : '');
        row.insertCell().textContent = fmt(group.mean);
        row.insertCell().textContent = fmt(group.median);
        row.insertCell().textContent = Number.isFinite(group.low) ? fmt(group.low)+'–'+fmt(group.high) : '—';
        const cell = row.insertCell();
        if (group === baseline) cell.textContent = 'Baseline';
        else if (group.samples.length < loadoutWindow) cell.textContent = 'Gathering';
        else if (baseline && Number.isFinite(group.mean)) {
          const diff = group.mean-baseline.mean, sign = diff > 0 ? '+' : '';
          cell.textContent = sign+fmt(diff)+(baseline.mean ? ' ('+sign+(100*diff/baseline.mean).toFixed(1)+'%)' : '');
        } else cell.textContent = '—';
      }
    }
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
    if (count && Number.isFinite(group.mean)) ribbon.title = 'Mean '+fmt(group.mean)+' party Sentry DMG/min. Open loadout trials.';
    else ribbon.title = 'Open rolling five-hunt loadout comparisons';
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
      if (panel) panel.textContent = 'Loadout samples could not be read.';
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

