const huntPowerHour = 3600000;
const huntPowerDay = 24 * huntPowerHour;

function huntPowerSegmentEnd(row) {
  if (Number.isFinite(row.date) && row.date > 0) return row.date;
  if (Number.isFinite(row.started) && row.started > 0) return row.started + (row.offsetMs ?? 0) + row.duration;
  return null;
}

function huntPowerMember(name, row, role = row?.role) {
  return {name, role, portrait:row?.portrait, items:row?.weapon ? [row.weapon] : [],
    bagItems:row ? recordedBagItems(row,true) : undefined};
}

function collectHuntPowerSegments(rows, hunt) {
  const segments = capturedPartySegments(rows), players = new Set();
  for (const row of rows) {
    if (row.source !== 'Capture' || !row.actor) continue;
    if (row.player) players.add(row.player);
    if (row.role === 'Player') players.add(row.actor);
  }
  const results = [];
  for (const members of segments.values()) {
    const lead = members.find(r => r.actor === r.player) ?? members.find(r => r.role === 'Player');
    const clock = members.reduce((longest, r) => r.duration > longest.duration ? r : longest, lead ?? members[0]);
    const ended = huntPowerSegmentEnd(clock);
    if (!Number.isFinite(ended)) continue;
    const player = lead?.actor || clock.player || (players.size === 1 ? players.values().next().value : null);
    const observed = members.filter(r => evidenceActor(r) && r.actor !== player && r.role !== 'Player' && (player || !isSoniaName(r.actor)));
    const listed = (clock.lineup || '').split(' / ').filter(Boolean);
    const names = [...new Set(listed.length ? listed : observed.map(r => r.actor))].sort();
    // Captures list recruits separately from the player and repeat party time and XP on each actor row.
    const groupKnown = player && (names.length || clock.size === 1) && !names.includes(player) &&
      (clock.size ? names.length + 1 === clock.size : listed.length > 0);
    const ms = clock.duration, sentryMs = recordedSentryMs(clock);
    const totalDamage = row => row.standardDamage ?? (sentryMs > 0 && !row.sentryDamageUnavailable ? row.damage : null);
    const sentryDamage = row => row.sentryDamageUnavailable ? null : row.damage;
    const recruits = observed.filter(r => identifiedPartyWeapon(r.weapon) && (!listed.length || listed.includes(r.actor)))
      .map(r => {
        const weapon = rankWeapon(r.weapon).label;
        return {key:JSON.stringify([r.actor, weapon]), label:r.actor, detail:weapon, actor:r.actor, members:[huntPowerMember(r.actor, r)],
          totalDamage:r.duration === ms ? totalDamage(r) : null, sentryDamage:r.duration === ms ? sentryDamage(r) : null};
      });
    let group = null;
    if (groupKnown) {
      const roster = [player, ...names], actors = new Map(members.map(r => [r.actor, r]));
      const complete = roster.every(name => actors.has(name)) && members.every(r => r.duration === ms);
      const sum = read => {
        const amounts = members.map(read);
        return complete && amounts.every(Number.isFinite) ? amounts.reduce((total, n) => total + n, 0) : null;
      };
      const cave = bestHuntCave(clock.room, clock.cave);
      group = {key:JSON.stringify([cave.toLowerCase(), ...roster]), label:roster.join(', '), detail:cave || 'Unknown cave',
        members:roster.map(name => huntPowerMember(name, actors.get(name), name === player ? 'Player' : undefined)),
        totalDamage:sum(totalDamage), sentryDamage:sum(sentryDamage)};
    }
    const segment={party:partyReadings(members),partyMs:ms,hunt,ended,offset:clock.offsetMs??0,offsetMs:clock.offsetMs,date:ended,ms,duration:ms,sentryMs,
      xp:clock.xp,charmXp:clock.charmXp,rankXp:charmFreeXp(clock),mana:clock.mana,recruits,group};
    for(const row of members)noteXpCap(segment,row);
    if(ms>0||segment.xpCapped||segment.xpCap)results.push(segment);
  }
  return results;
}

function addHuntPowerReading(board, entry, segment, limit) {
  let total = board.get(entry.key);
  if (!total) {
    total = {key:entry.key, label:entry.label, detail:entry.detail, actor:entry.actor, members:entry.members, hunt:segment.hunt, ended:segment.ended,
      ms:0, xp:0, rankXp:0, totalDamage:0, sentryDamage:0, sentryMs:0, confirmedSentryMs:0,
      companions:new Map(), sources:new Map(), capMs:0, capArea:0, sentryCapMs:0, sentryCapArea:0};
    board.set(entry.key, total);
  }
  const ms = Math.min(limit - total.ms, segment.ms);
  if (!ms && (total.ms>=limit || segment.ms || !(segment.xp > 0))) return;
  let source = total.sources.get(segment.hunt);
  if (!source) {
    source = {hunt:segment.hunt, ended:segment.ended, sentry:false};
    total.sources.set(segment.hunt, source);
  }
  if (segment.sentryMs > 0) source.sentry = true;
  // Only segment totals are archived. Prorate the oldest segment when the window cuts through it.
  const fraction = segment.ms ? ms / segment.ms : 1;
  const add = (accumulated, value) => accumulated !== null && Number.isFinite(value) ? accumulated + fraction * value : null;
  if (entry.actor && segment.partyMs > 0) {
    addCompanions(total.companions, segment.party, entry.actor, segment.partyMs, ms / segment.partyMs);
  }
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

function buildHuntPowerBoards(segments, xpOnly = false, limit = huntPowerHour) {
  const recruits = new Map(), groups = new Map();
  if(xpOnly){
    const hunts=new Map();
    for(const segment of segments){
      if(!hunts.has(segment.hunt))hunts.set(segment.hunt,[]);
      hunts.get(segment.hunt).push(segment);
    }
    segments=[...hunts.values()].flatMap(hunt=>xpRankingSegments(hunt).map(s=>({...s,
      ms:s.duration,ended:s.ended-s.ms+s.duration,rankXp:charmFreeXp(s)})));
  }
  for (const segment of segments.sort((a, b) => b.ended - a.ended || a.hunt.localeCompare(b.hunt) || b.offset - a.offset)) {
    if(!segment.ms&&!xpOnly)continue;
    for (const entry of segment.recruits) addHuntPowerReading(recruits, entry, segment, limit);
    if (segment.group) addHuntPowerReading(groups, segment.group, segment, limit);
  }
  const dps = (damage, ms) => Number.isFinite(damage) && ms > 0 ? damage * 1000 / ms : null;
  const cap = (area, coverage, ms) => ms > 0 && coverage >= ms * .95 ? area / coverage : null;
  function scores(board) {
    return [...board.values()].filter(entry=>!xpOnly||entry.ms>0).map(entry => {
      const sentryDps = dps(entry.sentryDamage, entry.confirmedSentryMs);
      const sentryCap = cap(entry.sentryCapArea, entry.sentryCapMs, entry.confirmedSentryMs);
      return {...entry, dps:sentryDps, totalDps:dps(entry.totalDamage, entry.ms),
        sentryDpsPerMana:sentryDps !== null && sentryCap !== null ? sentryDps * 1e6 / sentryCap : null,
        cap:cap(entry.capArea, entry.capMs, entry.ms), rate:killXpPerHour(entry.xp, entry.ms), rankRate:killXpPerHour(entry.rankXp, entry.ms)};
    });
  }
  return {recruits:scores(recruits), groups:scores(groups)};
}

function huntPowerHistory(hunts, scope, metric, weighted, includeCharms) {
  const combos = new Map();
  for (const hunt of hunts) {
    const basis = ['rate', 'xp'].includes(metric) ? hunt.xp : hunt.all;
    for (const entry of huntBoardXp(basis[scope], includeCharms)) {
      const score = huntScore(entry, metric, weighted);
      if (!Number.isFinite(score)) continue;
      if (!combos.has(entry.key)) combos.set(entry.key, []);
      combos.get(entry.key).push({...entry, score});
    }
  }
  for (const results of combos.values()) {
    results.sort((a, b) => b.score - a.score || b.ended - a.ended || a.hunt.localeCompare(b.hunt));
  }
  return combos;
}

function huntPowerMetrics(segments, limit) {
  const all = buildHuntPowerBoards(segments, false, limit);
  const xp = segments.some(s => s.xpCapped || s.xpCap) ? buildHuntPowerBoards(segments, true, limit) : all;
  return {all, xp};
}

function rankHuntPowerRows(boards, history, scope, metric, weighted, includeCharms, method) {
  const basis = ['xp','rate'].includes(metric) ? boards.xp : boards.all;
  const individual = method === 'individual';
  const rows = individual
    ? boards.hunts.flatMap(hunt => {
        const sample = ['xp','rate'].includes(metric) ? hunt.xp : hunt.all;
        return huntBoardXp(sample[scope], includeCharms).map(entry => ({
          ...entry, key:JSON.stringify([entry.hunt, entry.key]), score:huntScore(entry, metric, weighted)
        }));
      })
    : method === 'latest'
    ? huntBoardXp(basis[scope], includeCharms).map(entry => ({...entry, score:huntScore(entry, metric, weighted)}))
    : [...history.values()].map(results => ({...results[0], ...bestHuntScoreSample(results, method, 'score')}));
  return rows.sort((a, b) => compareValues(a.score, b.score, true) || b.ended - a.ended ||
    a.label.localeCompare(b.label) || (a.detail || '').localeCompare(b.detail || ''));
}

function isStaleHuntPower(lastHunted, now) {
  return now - lastHunted > huntPowerDay;
}

function setupHuntPowerRankings() {
  const views = [
    {page:$('hunt-power-rankings'), root:$('huntPowerCards'), status:$('huntPowerStatus'), scope:'recruits', empty:'No recorded recruit and weapon pairs yet.'},
    {page:$('group-power-rankings'), root:$('groupPowerCards'), status:$('groupPowerStatus'), scope:'groups', empty:'No recorded group lineups yet.'}
  ];
  const visible = () => views.find(view => !view.page.hidden);
  const dates = new Intl.DateTimeFormat(undefined, {dateStyle:'short', timeStyle:'short'});
  let request = 0, samples = new Map(), boards = null, lineupProfiles = new Map();
  let filterKey, loaded = false;

  function scopedBoards(filters) {
    const key = JSON.stringify(filters);
    if (boards && filterKey === key) return boards;
    const matching = [...samples.values()].filter(hunt => matchesBestHunt(hunt.context, filters));
    boards = huntPowerMetrics(matching.flatMap(hunt => hunt.segments), huntPowerHour);
    boards.eligibleCount = matching.filter(hunt=>hunt.segments.length).length;
    boards.hunts = matching.map(hunt => hunt.totals ??= huntPowerMetrics(hunt.segments, Infinity));
    filterKey = key;
    return boards;
  }

  function ageRows() {
    const view = visible();
    if (!view) return;
    const now = Date.now();
    for (const card of view.root.children) {
      card.toggleAttribute('data-stale', isStaleHuntPower(Number(card.dataset.lastHunted), now));
    }
  }

  function render() {
    const view = visible();
    if (!view || !loaded) return;
    const {root, status, scope, empty} = view;
    const {metric, weighted, includeCharms} = readHuntRankSettings();
    const individual = scope === 'groups' && !$('huntGroupMode').checked;
    const method = individual ? 'individual' : $('huntRankSample').value;
    const label = boardMetricLabel(metric, weighted, includeCharms);
    const filters = bestHuntFilters.read();
    const boards = scopedBoards(filters);
    const history = individual ? new Map() : huntPowerHistory(boards.hunts, scope, metric, weighted, includeCharms);
    const rows = rankHuntPowerRows(boards, history, scope, metric, weighted, includeCharms, method);
    const huntLabel = individual ? 'hunt' : method === 'latest' ? 'last hunt' : 'best hunt';
    let previous, place;
    const eligibleText=' · '+boards.eligibleCount+' eligible '+(boards.eligibleCount===1?'capture':'captures');
    status.textContent = rows.length ? rows.length + ' matching ' + (scope === 'groups'
      ? (individual ? (rows.length === 1 ? 'hunt entry' : 'hunt entries') : (rows.length === 1 ? 'lineup' : 'lineups')) : (rows.length === 1 ? 'recruit and weapon pair' : 'recruit and weapon pairs')) + eligibleText
      : !samples.size ? 'Connect to IdleTK and finish a hunt to start ranking.'
      : !boards.hunts.length ? 'No captures match. Clear filters to see all caves.'
      : !boards.eligibleCount
        ? 'No eligible captures here. Record over 15 minutes or fill the XP bar outside Tiger Palace. See all captures in Archived Hunts.' : empty;
    const cards = rows.map((entry, index) => {
      if (entry.score !== previous) place = index + 1;
      previous = entry.score;
      const rank = entry.score === null ? null : place;
      const sources = entry.sample ?? [...entry.sources.values()].filter(source => metric !== 'dps' || source.sentry);
      const report = entry.score !== null && sources.length === 1 ? {hunt:sources[0].hunt, actor:entry.actor} : null;
      const {card, meta, score} = bestHuntRankCard(entry.key, rank, entry.label, label, boardValue(metric, entry.score), report);
      if (method === 'latest') card.dataset.lastHunted = entry.ended;
      if (entry.detail) lineupElement(meta, 'span', 'rankWeaponName', entry.detail);
      const ended = dates.format(entry.ended);
      const link = lineupElement(meta, 'a', 'rankHuntLink');
      const at = lineupElement(link, 'time', '', ended);
      at.dateTime = new Date(entry.ended).toISOString();
      link.setAttribute('aria-label', 'Open the ' + huntLabel + ' for ' + entry.label + ' from ' + ended);
      link.dataset.rankAction = 'hunt';
      linkHuntReport(link, entry.hunt, entry.actor);
      if (entry.score !== null && metric !== 'sentryMs') score.title = comparisonNumber.format(entry.score);
      if (!entry.sample) {
        const sample = lineupElement(meta, 'span', 'rankSample', formatSentryDuration(entry.ms) + ' sampled');
        if (!individual) lineupElement(sample, 'span', 'huntPowerStale', ' · Over 24h ago');
      } else {
        const count = entry.sample.length;
        lineupElement(meta, 'span', 'rankSample', method === 'best' ? 'Best single hunt' :
          'Top 5 average · ' + count + (count === 1 ? ' hunt' : ' hunts'));
      }
      const results = history.get(entry.key) || [];
      addBestHuntCardDetails(card, 'Hunt history and lineup', body => {
        const partyDps = samples.get(entry.hunt)?.context.partyDps;
        const readings = lineupElement(body, 'div', 'rankDetailReadings');
        lineupElement(readings, 'span', '', (individual ? 'Full hunt' : method === 'latest' ? 'Last hunt' : 'Best hunt') +
          ' party contributed DPS · ' + meterNumber(partyDps));
        if (results.length) {
          const average = results.reduce((sum, result) => sum + result.score, 0) / results.length;
          lineupElement(readings, 'strong', '', 'Average ' + label + ' · ' + boardValue(metric, average));
          lineupElement(readings, 'span', '', 'Across ' + results.length + (results.length === 1 ? ' hunt' : ' hunts'));
        }
        if (individual) {
          const hunt = samples.get(entry.hunt);
          renderBestHuntBreakdown(body, entry.hunt, hunt.context, hunt.revision);
        }
        if (entry.score !== null && sources.length > 1) {
          const reports = lineupElement(body, 'details', 'rankMoreResults');
          lineupElement(reports, 'summary', '', 'Hunts in sample (' + sources.length + ')');
          const list = lineupElement(reports, 'ul', 'rankSampleHunts');
          for (const source of sources) {
            const item = lineupElement(list, 'li');
            linkHuntReport(lineupElement(item, 'a', 'recordHuntLink', dates.format(source.ended)), source.hunt, entry.actor);
          }
        }
        const cast = entry.actor ? lineupElement(body, 'div', 'recruitWithParty') : body;
        renderHuntParty(cast, entry, lineupProfiles, undefined, {compact:true, celebrate:rank === 1});
        if (entry.actor) renderCompanions(cast, entry.companions);
        if (results.length) {
          renderBestHuntResults(body, results, 'Top hunts by ' + label, (row, result) => {
            const layout = lineupElement(row, 'div', 'recruitResultRow');
            const resultLink = lineupElement(layout, 'a', 'recordHuntLink', dates.format(result.ended));
            linkHuntReport(resultLink, result.hunt, entry.actor);
            lineupElement(resultLink, 'strong', '', boardValue(metric, result.score));
            if (entry.actor) renderCompanions(layout, result.companions);
            const hunt = samples.get(result.hunt);
            renderBestHuntBreakdown(row, result.hunt, hunt.context, hunt.revision);
          });
        }
      });
      return card;
    });
    replaceBestHuntCards(root, cards);
    ageRows();
  }

  async function refresh() {
    const view = visible();
    if (!view) return;
    const {status} = view;
    const version = ++request, next = new Map();
    if (!loaded) status.textContent = 'Reading hunt records…';
    try {
      await visitCompactEvidenceHunts((rows, meta) => {
        const cached = samples.get(meta.id);
        if (cached?.revision === meta.revision) {next.set(meta.id, cached); return}
        const {eligible} = leaderboardCapture(rows, meta);
        const context = bestHuntCaptureContext(rows, meta.trial?.gear?.mode);
        const segments = eligible && !meta.excluded ? collectHuntPowerSegments(rows, meta.id) : [];
        next.set(meta.id, {revision:meta.revision, context, segments});
      }, {includeExcluded:true});
      if (version !== request) return;
      const names = new Set();
      for (const {segments} of next.values()) {
        for (const {group, recruits} of segments) {
          if (group) for (const member of group.members) names.add(member.name);
          for (const recruit of recruits) names.add(recruit.actor);
        }
      }
      const nextProfiles = new Map();
      // The stored profile has the celebration pose even when a segment already has standing art.
      await loadLineupProfiles([[...names].map(name => ({name}))], nextProfiles);
      if (version !== request) return;
      samples = next;
      loaded = true;
      boards = null;
      lineupProfiles = nextProfiles;
      if (visible()) {
        bestHuntFilters.setRecords([...next.values()].map(hunt => hunt.context));
        render();
      }
    } catch (error) {
      if (version !== request) return;
      status.textContent = 'Could not read hunt records.';
      fail(error);
    }
  }

  $('refresh').addEventListener('click', refresh);
  for (const id of ['huntMetric', 'huntBasis', 'rankIncludeCharms']) $(id).addEventListener('change', render);
  archiveCheckpoints.addEventListener('message', ({data}) => {
    if (data?.changedHunts?.length) refresh();
  });
  setInterval(ageRows, 60000);
  return {refresh, render};
}
