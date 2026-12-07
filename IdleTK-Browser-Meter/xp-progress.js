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

function* xpProgressDaySpans(start, end) {
  while (start < end) {
    const date = new Date(start);
    const day = xpProgressDay(date);
    const boundary = Math.min(end, date.setHours(24, 0, 0, 0));
    yield {day, ms: boundary - start};
    start = boundary;
  }
}

function extendXpProgress(buckets, player, start, end) {
  for (const {day, ms} of xpProgressDaySpans(start, end)) addXpProgressBucket(buckets, player, day, ms, 0);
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

function legacyXpProgress(row) {
  if (!row?.actor || !Number.isFinite(row.xp) || row.xp < 0 ||
      !Number.isFinite(row.duration) || row.duration <= 0 || !row.heldControl) return [];
  let control;
  try { control = JSON.parse(row.heldControl); } catch { return []; }
  // Legacy loadout observations stored the player level as the third entry.
  if (!Array.isArray(control) || control[2] !== 99) return [];

  const start = Number.isFinite(row.started) && Number.isFinite(row.offsetMs) && row.offsetMs >= 0
    ? row.started + row.offsetMs
    : Number.isFinite(row.date) ? row.date - row.duration : NaN;
  const end = start + row.duration;
  if (!(start > 0) || !Number.isFinite(new Date(end).getTime())) return [];
  const spans = [...xpProgressDaySpans(start, end)];
  const mana = row.mana;
  const cap = mana?.capMean ?? (mana?.capMin === mana?.capMax ? mana?.capMax : null);
  const manaMs = Number.isFinite(cap) && cap > 0 && Number.isFinite(mana.ms) && mana.ms > 0
    ? Math.min(row.duration, mana.ms) : 0;
  return spans.map(({day, ms}) => {
    const fraction = ms / row.duration;
    return {character: row.actor, ascension: null, day, ms, xp: row.xp * fraction,
      manaMs: manaMs * fraction, manaArea: manaMs ? manaMs * cap * fraction : 0,
      estimated: spans.length > 1};
  });
}

function addDailyXpProgress(totals, key, sample, label) {
  let row = totals.get(key);
  if (!row) {
    row = {day: sample.day, label, ms: 0, xp: 0, manaMs: 0, manaArea: 0, estimated: false};
    totals.set(key, row);
  }
  row.ms += sample.ms;
  row.xp += sample.xp;
  row.manaMs += sample.manaMs;
  row.manaArea += sample.manaArea;
  row.estimated ||= sample.estimated === true;
}

function collectXpProgress(groups, rows) {
  const segments = new Map();
  for (const row of rows) {
    if (row.source !== 'Capture' || !row.segment) continue;
    let entry = segments.get(row.segment);
    if (!entry) segments.set(row.segment, entry = {});
    if (Array.isArray(row.xpProgress)) entry.recorded ??= row;
    if (row.role === 'Player') entry.player ??= row;
  }
  for (const {recorded, player} of segments.values()) {
    // A level-aware checkpoint already includes every eligible sample in its segment.
    const row = recorded ?? player;
    const samples = recorded ? recorded.xpProgress : legacyXpProgress(player);
    if (!samples.length) continue;
    const label = caveLabel(row.room, row.cave, row.roomName);
    const cave = label.toLowerCase();
    for (const sample of samples) {
      if (!sample || typeof sample.character !== 'string' || !sample.character ||
          (recorded && (!Number.isSafeInteger(sample.ascension) || sample.ascension < 0)) ||
          typeof sample.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(sample.day) || !Number.isFinite(Date.parse(sample.day)) ||
          new Date(sample.day).toISOString().slice(0,10)!==sample.day ||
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
