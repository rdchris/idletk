const huntPowerHour = 3600000;
const huntPowerDay = 24 * huntPowerHour;

function huntPowerSegmentEnd(row) {
  if (Number.isFinite(row.date) && row.date > 0) return row.date;
  if (Number.isFinite(row.started) && row.started > 0) return row.started + (row.offsetMs ?? 0) + row.duration;
  return null;
}

function collectHuntPowerSegments(rows, hunt) {
  const segments = new Map(), players = new Set();
  for (const row of rows) {
    if (row.source !== 'Capture' || !row.actor) continue;
    if (row.player) players.add(row.player);
    if (row.role === 'Player') players.add(row.actor);
    if (!Number.isFinite(row.duration) || row.duration <= 0) continue;
    const key = row.segment || row.id.slice(0, -(row.actor.length + 1));
    if (!segments.has(key)) segments.set(key, []);
    segments.get(key).push(row);
  }
  const results = [];
  for (const members of segments.values()) {
    const lead = members.find(r => r.actor === r.player) ?? members.find(r => r.role === 'Player');
    const clock = members.reduce((longest, r) => r.duration > longest.duration ? r : longest, lead ?? members[0]);
    const ended = huntPowerSegmentEnd(clock);
    if (!Number.isFinite(ended)) continue;
    const player = lead?.actor || clock.player || (players.size === 1 ? players.values().next().value : null);
    const observed = members.filter(r => evidenceActor(r) && r.actor !== player && r.role !== 'Player' && !isSoniaName(r.actor));
    const listed = (clock.lineup || '').split(' / ').filter(Boolean);
    const names = [...new Set(listed.length ? listed : observed.map(r => r.actor))].sort();
    // Captures list recruits separately from the player and repeat party time and XP on each actor row.
    const groupKnown = player && names.length && !names.includes(player) &&
      (clock.size ? names.length + 1 === clock.size : listed.length > 0);
    const ms = clock.duration, sentryMs = recordedSentryMs(clock);
    const totalDamage = row => row.standardDamage ?? (sentryMs > 0 && !row.sentryDamageUnavailable ? row.damage : null);
    const sentryDamage = row => row.sentryDamageUnavailable ? null : row.damage;
    const recruits = observed.filter(r => identifiedPartyWeapon(r.weapon) && (!listed.length || listed.includes(r.actor)))
      .map(r => {
        const weapon = rankWeapon(r.weapon).label;
        return {key:JSON.stringify([r.actor, weapon]), label:r.actor, detail:weapon, actor:r.actor,
          totalDamage:r.duration === ms ? totalDamage(r) : null, sentryDamage:r.duration === ms ? sentryDamage(r) : null};
      });
    let group = null;
    if (groupKnown) {
      const roster = [player, ...names], actors = new Set(members.map(r => r.actor));
      const complete = roster.every(name => actors.has(name)) && members.every(r => r.duration === ms);
      const sum = read => {
        const amounts = members.map(read);
        return complete && amounts.every(Number.isFinite) ? amounts.reduce((total, n) => total + n, 0) : null;
      };
      group = {key:JSON.stringify(roster), label:roster.join(', '), totalDamage:sum(totalDamage), sentryDamage:sum(sentryDamage)};
    }
    results.push({hunt, ended, offset:clock.offsetMs ?? 0, ms, sentryMs, xp:clock.xp,
      rankXp:charmFreeXp(clock), mana:clock.mana, recruits, group});
  }
  return results;
}

function addHuntPowerReading(board, entry, segment) {
  let total = board.get(entry.key);
  if (!total) {
    total = {key:entry.key, label:entry.label, detail:entry.detail, actor:entry.actor, hunt:segment.hunt, ended:segment.ended,
      ms:0, xp:0, rankXp:0, totalDamage:0, sentryDamage:0, sentryMs:0, confirmedSentryMs:0,
      capMs:0, capArea:0, sentryCapMs:0, sentryCapArea:0};
    board.set(entry.key, total);
  }
  const ms = Math.min(huntPowerHour - total.ms, segment.ms);
  if (!ms) return;
  // Only segment totals are archived. Prorate the oldest segment when the window cuts through it.
  const fraction = ms / segment.ms;
  const add = (accumulated, value) => accumulated !== null && Number.isFinite(value) ? accumulated + fraction * value : null;
  total.ms += ms;
  total.xp = add(total.xp, segment.xp);
  total.rankXp = add(total.rankXp, segment.rankXp);
  total.totalDamage = add(total.totalDamage, entry.totalDamage);
  total.sentryMs = add(total.sentryMs, segment.sentryMs);
  if (segment.sentryMs > 0) {
    total.confirmedSentryMs += fraction * segment.sentryMs;
    total.sentryDamage = add(total.sentryDamage, entry.sentryDamage);
  }
  const m = segment.mana, cap = m?.capMean ?? (m?.capMin === m?.capMax ? m?.capMax : null);
  if (Number.isFinite(cap) && cap > 0 && m.ms > 0) {
    const observed = Math.min(segment.ms, m.ms) * fraction;
    const sentryObserved = Math.min(observed, (segment.sentryMs || 0) * fraction);
    total.capMs += observed;
    total.capArea += cap * observed;
    total.sentryCapMs += sentryObserved;
    total.sentryCapArea += cap * sentryObserved;
  }
}

function buildHuntPowerBoards(segments) {
  const recruits = new Map(), groups = new Map();
  for (const segment of segments.sort((a, b) => b.ended - a.ended || a.hunt.localeCompare(b.hunt) || b.offset - a.offset)) {
    for (const entry of segment.recruits) addHuntPowerReading(recruits, entry, segment);
    if (segment.group) addHuntPowerReading(groups, segment.group, segment);
  }
  const dps = (damage, ms) => Number.isFinite(damage) && ms > 0 ? damage * 1000 / ms : null;
  const cap = (area, coverage, ms) => ms > 0 && coverage >= ms * .95 ? area / coverage : null;
  function scores(board) {
    return [...board.values()].map(entry => {
      const sentryDps = dps(entry.sentryDamage, entry.confirmedSentryMs);
      const sentryCap = cap(entry.sentryCapArea, entry.sentryCapMs, entry.confirmedSentryMs);
      return {...entry, dps:sentryDps, totalDps:dps(entry.totalDamage, entry.ms),
        sentryDpsPerMana:sentryDps !== null && sentryCap !== null ? sentryDps * 1e6 / sentryCap : null,
        cap:cap(entry.capArea, entry.capMs, entry.ms), rate:killXpPerHour(entry.xp, entry.ms), rankRate:killXpPerHour(entry.rankXp, entry.ms)};
    });
  }
  return {recruits:scores(recruits), groups:scores(groups)};
}

function isStaleHuntPower(lastHunted, now) {
  return now - lastHunted > huntPowerDay;
}

function setupHuntPowerRankings() {
  const page = $('hunt-power-rankings'), root = $('huntPowerTable'), status = $('huntPowerStatus');
  const nav = $('huntPowerScopes'), dates = new Intl.DateTimeFormat(undefined, {dateStyle:'short', timeStyle:'short'});
  let scope = 'recruits', request = 0, samples = new Map(), boards = null;

  function ageRows() {
    if (page.hidden) return;
    const now = Date.now();
    for (const row of root.querySelectorAll('[data-last-hunted]')) {
      row.toggleAttribute('data-stale', isStaleHuntPower(Number(row.dataset.lastHunted), now));
    }
  }

  function render() {
    if (page.hidden || !boards) return;
    const {metric, weighted, includeCharms} = readHuntRankSettings();
    const label = boardMetricLabel(metric, weighted, includeCharms), first = scope === 'recruits' ? 'Recruit / weapon' : 'Group';
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.powerEntry : null;
    const rows = huntBoardXp(boards[scope], includeCharms).map(entry => ({...entry, score:huntScore(entry, metric, weighted)}))
      .sort((a, b) => compareValues(a.score, b.score, true) || b.ended - a.ended ||
        a.label.localeCompare(b.label) || (a.detail || '').localeCompare(b.detail || ''));
    let previous, place;
    root.replaceChildren();
    root.hidden = !rows.length;
    root.setAttribute('aria-label', (scope === 'recruits' ? 'Recruit' : 'Group') + ' power rankings by ' + label);
    status.textContent = rows.length ? '' : 'No recorded ' + (scope === 'recruits' ? 'recruit and weapon pairs' : 'group lineups') + ' yet.';
    if (!rows.length) return;
    metricTable(root, ['Rank', first, label, 'Hunting time', 'Last hunted'], rows.map((r, i) => {
      if (r.score !== previous) place = i + 1;
      previous = r.score;
      return [r.score === null ? '—' : place, r.label, boardValue(metric, r.score), formatSentryDuration(r.ms), ''];
    }), {skip:[0,1,2,3,4], initial:{col:2,desc:true}});
    for (const [i, row] of [...root.querySelector('tbody').rows].entries()) {
      const entry = rows[i];
      row.dataset.lastHunted = entry.ended;
      if (entry.detail) lineupElement(row.cells[1], 'small', '', entry.detail);
      if (entry.score !== null && metric !== 'sentryMs') row.cells[2].title = comparisonNumber.format(entry.score);
      const link = lineupElement(row.cells[4], 'a', 'recordHuntLink');
      const at = lineupElement(link, 'time', '', dates.format(entry.ended));
      at.dateTime = new Date(entry.ended).toISOString();
      link.dataset.powerEntry = entry.key;
      link.href = '#history/hunt/' + encodeURIComponent(entry.hunt) + (entry.actor ? '/' + encodeURIComponent(entry.actor) : '');
      link.onclick = event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openArchivedHunt(entry.hunt, {actor:entry.actor}).catch(fail);
      };
      lineupElement(row.cells[4], 'small', 'huntPowerStale', 'Over 24h ago');
      if (entry.key === focused) link.focus({preventScroll:true});
    }
    ageRows();
  }

  async function refresh() {
    if (page.hidden) return;
    const version = ++request, next = new Map();
    if (!boards) status.textContent = 'Reading hunt records…';
    try {
      await visitCompactEvidenceHunts((rows, meta) => {
        const cached = samples.get(meta.id);
        next.set(meta.id, cached?.revision === meta.revision ? cached :
          {revision:meta.revision, segments:collectHuntPowerSegments(rows, meta.id)});
      });
      if (version !== request) return;
      samples = next;
      boards = buildHuntPowerBoards([...samples.values()].flatMap(hunt => hunt.segments));
      render();
    } catch (error) {
      if (version !== request) return;
      status.textContent = 'Could not read hunt records.';
      fail(error);
    }
  }

  function open(tool) {
    const selected = tool === 'groups' ? 'groups' : 'recruits';
    for (const link of nav.querySelectorAll('a')) {
      if (link.hash.endsWith('/' + selected)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (selected !== scope) {
      scope = selected;
      render();
    }
  }
  $('refresh').addEventListener('click', refresh);
  $('huntRankSettings').addEventListener('change', render);
  archiveCheckpoints.addEventListener('message', ({data}) => {
    if (data?.changedHunts?.length) refresh();
  });
  setInterval(ageRows, 60000);
  return {open, refresh};
}
