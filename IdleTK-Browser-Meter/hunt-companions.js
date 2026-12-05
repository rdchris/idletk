// Match teammates by capture segment, including the player and partially recorded lineups.
function capturedPartySegments(rows) {
  const segments = new Map();
  for (const row of rows) {
    if (row.source !== 'Capture' || !row.actor || !Number.isFinite(row.duration) || row.duration < 0) continue;
    const key = row.segment || row.id?.slice(0, -(row.actor.length + 1)) || row;
    if (!segments.has(key)) segments.set(key, []);
    segments.get(key).push(row);
  }
  return segments;
}

function partyReadings(rows) {
  const actors = new Map(rows.filter(evidenceActor).map(row => [row.actor, row]));
  const names = new Set(actors.keys());
  for (const row of rows) {
    if (row.player) names.add(row.player);
    for (const name of (row.lineup || '').split(' / ').filter(Boolean)) names.add(name);
  }
  return [...names].map(name => {
    const row = actors.get(name);
    const sentryMs = row ? recordedSentryMs(row) : null;
    return {name, role:row?.role, portrait:row?.portrait, weapon:row?.weapon,
      duration:row?.duration, sentryMs, damage:row?.sentryDamageUnavailable ? null : row?.damage,
      totalDamage:row?.standardDamage ?? (sentryMs > 0 && !row.sentryDamageUnavailable ? row.damage : null)};
  });
}

function addCompanions(totals, readings, actor, duration, fraction) {
  if (!(duration > 0 && fraction > 0)) return;
  for (const member of readings) {
    if (member.name === actor) continue;
    const key = JSON.stringify([member.name, member.weapon || '']);
    let total = totals.get(key);
    if (!total) {
      total = {...member, time:0, sentryTime:0, damageSum:0, sentrySum:0};
      totals.set(key, total);
    }
    const complete = member.duration === duration;
    total.time += duration * fraction;
    total.damageSum = complete && Number.isFinite(member.totalDamage) && total.damageSum !== null
      ? total.damageSum + member.totalDamage * fraction : null;
    if (member.sentryMs > 0) total.sentryTime += member.sentryMs * fraction;
    if (!complete || member.sentryMs === null || (member.sentryMs > 0 && !Number.isFinite(member.damage))) total.sentrySum = null;
    else if (member.sentryMs > 0 && total.sentrySum !== null) total.sentrySum += member.damage * fraction;
  }
}

function renderCompanions(parent, totals) {
  const party = lineupElement(parent, 'div', 'resultCompanions');
  if (!totals?.size) {
    party.textContent = 'No other party members recorded';
    return;
  }
  for (const member of totals.values()) {
    const tile = lineupElement(party, 'div', 'resultCompanion');
    const art = lineupElement(tile, 'span', 'companionPortrait');
    art.append(memberAvatar(member, null, 'center', false));
    const text = lineupElement(tile, 'div', '');
    lineupElement(text, 'strong', '', member.name);
    const weapon = identifiedPartyWeapon(member.weapon) ? rankWeapon(member.weapon).label : 'Weapon unrecorded';
    lineupElement(text, 'span', '', weapon);
    const rate = (damage, time) => Number.isFinite(damage) && time > 0 ? meterNumber(1000 * damage / time) : '—';
    lineupElement(text, 'span', '', rate(member.sentrySum, member.sentryTime) + ' Sentry DPS');
    lineupElement(text, 'span', '', rate(member.damageSum, member.time) + ' total DPS');
  }
}

function bestHuntRankCard(key, rank, title, label, value, report) {
  const card = rankElement('article', 'huntRankCard');
  card.dataset.rankEntry = key;
  if (rank !== null) card.dataset.rank = rank;
  const head = lineupElement(card, 'div', 'rankHeadline');
  lineupElement(head, 'span', 'rankPlace', rank === null ? '—' : '#' + rank);
  const identity = lineupElement(head, 'div', 'rankIdentity');
  lineupElement(identity, 'h3', 'rankCave', title);
  const meta = lineupElement(identity, 'div', 'rankCardMeta');
  const primary = lineupElement(head, 'div', 'rankPrimary');
  const score = lineupElement(primary, report ? 'a' : 'strong', 'rankScore', value);
  if (report) {
    linkHuntReport(score, report.hunt, report.actor);
    score.dataset.rankAction = 'score';
  }
  lineupElement(primary, 'span', '', label);
  return {card, meta, score};
}

function addBestHuntCardDetails(card, label, render) {
  const details = lineupElement(card, 'details', 'rankDetails');
  const summary = lineupElement(details, 'summary', '', label);
  summary.dataset.rankAction = 'details';
  let mounted = false;
  details.addEventListener('toggle', () => {
    if (!details.open || mounted) return;
    mounted = true;
    render(lineupElement(details, 'div', 'rankDetailsBody'));
  });
}

function replaceBestHuntCards(root, cards) {
  const expanded = new Set([...root.children].filter(card => card.querySelector('.rankDetails[open]'))
    .map(card => card.dataset.rankEntry));
  const active = document.activeElement;
  const focusKey = root.contains(active) ? active.closest('[data-rank-entry]')?.dataset.rankEntry : undefined;
  root.replaceChildren(...cards);
  for (const card of cards) {
    const details = card.querySelector('.rankDetails');
    if (expanded.has(card.dataset.rankEntry)) details.open = true;
    if (card.dataset.rankEntry === focusKey) {
      const target = [...card.querySelectorAll('[data-rank-action]')]
        .find(element => element.dataset.rankAction === active.dataset.rankAction);
      (target ?? details.querySelector('summary')).focus({preventScroll:true});
    }
  }
}

function renderBestHuntResults(parent, results, label, render) {
  lineupElement(parent, 'h4', 'rankResultsHeading', 'Top hunts');
  let list = lineupElement(parent, 'ol', 'rankResults');
  list.setAttribute('aria-label', label);
  for (const [index, result] of results.entries()) {
    if (index === 5) {
      const more = lineupElement(parent, 'details', 'rankMoreResults');
      lineupElement(more, 'summary', '', 'Other hunts in average (' + (results.length - index) + ')');
      list = lineupElement(more, 'ol', 'rankResults');
      list.start = index + 1;
    }
    render(lineupElement(list, 'li'), result);
  }
}

// Use original checkpoints for weapon counts, including archived non-Sentry weapon readings.
function bestHuntMemberMetrics(rows) {
  const members = new Map();
  for (const segment of capturedPartySegments(rows).values()) {
    const duration = Math.max(...segment.map(r => r.duration));
    for (const reading of partyReadings(segment.map(archiveEvidenceRun))) {
      let member = members.get(reading.name);
      if (!member) {
        member = {name:reading.name, damage:0, sentryDamage:0, ms:0, sentryMs:0, weapons:new Map()};
        members.set(reading.name, member);
      }
      const complete = reading.duration === duration;
      member.ms += duration;
      if (duration <= 0) continue;
      member.damage = complete && Number.isFinite(member.damage) && Number.isFinite(reading.totalDamage)
        ? member.damage + reading.totalDamage : null;
      if (complete && Number.isFinite(reading.sentryMs)) {
        member.sentryMs += reading.sentryMs;
        if (reading.sentryMs > 0) member.sentryDamage = Number.isFinite(member.sentryDamage) && Number.isFinite(reading.damage)
          ? member.sentryDamage + reading.damage : null;
      } else member.sentryDamage = null;
    }
  }
  for (const line of summarizeWeaponRecordHunt(rows).lines) {
    const member = members.get(line.actor);
    if (!member || !['main','recruit','bag'].includes(line.slot)) continue;
    const labels = line.items.map(item => rankWeapon(item).label);
    const name = (labels.join(' / ') || weaponHistoryName(line.family)) + (line.slot === 'bag' ? ' (bag)' : '');
    const weapon = member.weapons.get(name) || {ms:0, procs:0};
    weapon.ms += line.countMs;
    weapon.procs += line.timedProcs;
    member.weapons.set(name, weapon);
  }
  return [...members.values()];
}

const bestHuntBreakdowns = new Map();
function renderBestHuntBreakdown(parent, id, context, revision) {
  const details = lineupElement(parent, 'details', 'bestHuntBreakdown');
  const cave = context.caveNames.join(' / ') || 'Unknown cave';
  const summary = lineupElement(details, 'summary', '', cave + ' · ' + formatSentryPercent(context.sentryPct) +
    ' Sentry · Party contributed DPS: ' + meterNumber(context.partyDps) + ' · Poet max mana: ' + formatPoetMana(context.manaRange));
  const body = lineupElement(details, 'div', 'bestHuntMembers');
  let loaded = false;
  details.ontoggle = async () => {
    if (!details.open || loaded) return;
    loaded = true;
    body.textContent = 'Reading hunt…';
    const key = JSON.stringify([id, revision, hideOverkill]);
    try {
      if (!bestHuntBreakdowns.has(key)) {
        if (bestHuntBreakdowns.size >= 64) bestHuntBreakdowns.delete(bestHuntBreakdowns.keys().next().value);
        bestHuntBreakdowns.set(key, rawWeaponHunt(id).then(bestHuntMemberMetrics));
      }
      const members = await bestHuntBreakdowns.get(key);
      body.replaceChildren();
      lineupElement(body, 'p', '', 'Full hunt · ' + formatSentryDuration(context.duration) + ' captured');
      for (const m of members) {
        const row = lineupElement(body, 'div', 'bestHuntMember');
        linkHuntReport(lineupElement(row, 'a', 'metricReportLink', m.name), id, m.name);
        const rate = (value, ms) => Number.isFinite(value) && ms > 0 ? meterNumber(value * 1000 / ms) : '—';
        lineupElement(row, 'span', '', rate(m.sentryDamage,m.sentryMs) + ' Sentry DPS · ' + rate(m.damage,m.ms) + ' total DPS');
        lineupElement(row, 'span', '', meterNumber(m.damage) + ' contributed damage');
        if (!m.weapons.size) lineupElement(row, 'span', '', 'Weapon PPM unrecorded');
        for (const [weapon, sample] of m.weapons)
          lineupElement(row, 'span', '', weapon + ' · ' + (sample.ms ? meterNumber(sample.procs * 60000 / sample.ms) : '—') + ' PPM');
      }
      if (!members.length) lineupElement(body,'p','','No party readings recorded.');
      if (context.cave) {
        const art = (await loadCaveArt([context.cave])).get(context.cave);
        if (art?.monster) {
          const img = document.createElement('img');
          img.alt=''; img.src=art.monster; summary.prepend(img);
        }
      }
    } catch {
      bestHuntBreakdowns.delete(key);
      body.textContent = 'Could not load this hunt. Close and reopen to retry.';
      loaded = false;
    }
  };
}
