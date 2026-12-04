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
