// Split captured time at local midnight. Each kill belongs to the day it was observed.
function xpProgressDay(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

function addXpProgressBucket(buckets, player, day, ms, xp) {
  const {character, ascension, maxMana} = player;
  const key = JSON.stringify([character, ascension, day]);
  const previous = buckets.get(key);
  buckets.set(key, {character, ascension, day,
    ms: (previous?.ms ?? 0) + ms, xp: (previous?.xp ?? 0) + xp,
    manaMs: (previous?.manaMs ?? 0) + (maxMana > 0 ? ms : 0),
    manaArea: (previous?.manaArea ?? 0) + (maxMana > 0 ? ms * maxMana : 0)});
}

function extendXpProgress(buckets, player, start, end) {
  while (start < end) {
    const date = new Date(start);
    const day = xpProgressDay(date);
    const boundary = Math.min(end, date.setHours(24, 0, 0, 0));
    addXpProgressBucket(buckets, player, day, boundary - start, 0);
    start = boundary;
  }
}

function observeXpProgress(segment, character, level, ascension, maxMana, at, xp) {
  if (segment.player) extendXpProgress(segment.buckets, segment.player, segment.at, at);
  segment.at = at;
  segment.player = level === 99 ? {character, ascension, maxMana: Number.isFinite(maxMana) ? maxMana : 0} : null;
  if (segment.player && xp > 0) addXpProgressBucket(segment.buckets, segment.player, xpProgressDay(new Date(at)), 0, xp);
}

function xpProgressCheckpoint(segment, at) {
  const buckets = new Map(segment.buckets);
  if (segment.player) extendXpProgress(buckets, segment.player, segment.at, at);
  return [...buckets.values()];
}

function addDailyXpProgress(totals, key, sample, label) {
  let row = totals.get(key);
  if (!row) {
    row = {day: sample.day, label, ms: 0, xp: 0, manaMs: 0, manaArea: 0};
    totals.set(key, row);
  }
  row.ms += sample.ms;
  row.xp += sample.xp;
  row.manaMs += sample.manaMs;
  row.manaArea += sample.manaArea;
}

function collectXpProgress(groups, rows) {
  const seen = new Set();
  for (const row of rows) {
    if (row.source !== 'Capture' || !row.segment || seen.has(row.segment) || !Array.isArray(row.xpProgress)) continue;
    seen.add(row.segment);
    const label = caveLabel(row.room, row.cave, row.roomName);
    const cave = label.toLowerCase();
    for (const sample of row.xpProgress) {
      if (!sample || typeof sample.character !== 'string' || !sample.character ||
          !Number.isSafeInteger(sample.ascension) || sample.ascension < 0 ||
          typeof sample.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(sample.day) || !Number.isFinite(Date.parse(sample.day)) ||
          ![sample.ms, sample.xp, sample.manaMs, sample.manaArea].every(n => Number.isFinite(n) && n >= 0)) continue;
      const {character, ascension, day} = sample;
      const key = JSON.stringify([character, ascension]);
      let group = groups.get(key);
      if (!group) {
        group = {character, ascension, latest: 0, days: new Map(), caves: new Map()};
        groups.set(key, group);
      }
      group.latest = Math.max(group.latest, row.date || 0);
      addDailyXpProgress(group.days, day, sample);
      addDailyXpProgress(group.caves, JSON.stringify([day, cave]), sample, label);
    }
  }
}

function xpProgressRates(totals) {
  const previous = new Map();
  return [...totals.values()].sort((a, b) => a.day.localeCompare(b.day) || (a.label || '').localeCompare(b.label || '', undefined, {numeric: true})).map(row => {
    const {label, ms, xp, manaMs, manaArea} = row;
    const rate = ms ? xp * 3600000 / ms : null;
    const baseline = previous.get(label);
    const change = rate !== null && baseline > 0 ? rate / baseline - 1 : null;
    if (rate !== null) previous.set(label, rate);
    return {...row, rate, change, maxMana: manaMs ? manaArea / manaMs : null};
  });
}
