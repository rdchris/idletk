// Best Hunts compares equipped pools, which stay meaningful as spells spend mana and vita.
const bestHuntReferenceKey = 'idletk-best-hunt-reference';

function bestHuntCave(room, title) {
  const tier = /^([a-z]+)[\s_-]*(\d+)$/i.exec(String(title ?? '').trim());
  if (tier && Object.hasOwn(legacyCaveNames, tier[1].toLowerCase())) {
    title = legacyCaveNames[tier[1].toLowerCase()] + ' ' + tier[2];
  }
  const cave = exactRoomCave(room, title);
  return cave?.trim().replace(/([a-z])[\s_-]*(\d+)$/i, '$1 $2') ?? '';
}

function bestHuntParty(size, mode) {
  if (mode === 'Clan hunt' || (!mode && size === 9)) return 'clan';
  return Number.isSafeInteger(size) && size > 0 ? String(size) : '';
}

function bestHuntPool(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

function bestHuntContext(segments, mode) {
  const caves = new Set(), parties = new Set();
  const ranges = {mana:{ms:0, low:Infinity, high:-Infinity}, vita:{ms:0, low:Infinity, high:-Infinity}};
  let ms = 0, sentry = 0, latest = null;
  function measure(range, low, high, covered) {
    if (!bestHuntPool(low) || !bestHuntPool(high) || high < low || !(covered > 0)) return;
    range.low = Math.min(range.low, low);
    range.high = Math.max(range.high, high);
    range.ms += covered;
  }
  for (const segment of segments) {
    const {duration, mana, maxVita, date, offsetMs} = segment;
    const cave = bestHuntCave(segment.room, segment.cave);
    const listed = segment.lineup?.split(' / ').filter(Boolean);
    const size = segment.size === undefined && listed?.length ? new Set(listed).size + 1 : segment.size;
    const party = bestHuntParty(size, segment.partyMode ?? mode);
    if (date > 0 && (!latest || date > latest.date || (date === latest.date && (offsetMs ?? 0) > latest.offset))) {
      latest = {cave, party, date, offset:offsetMs ?? 0,
        mana:bestHuntPool(mana?.cap ?? mana?.capMax ?? mana?.capMean), vita:bestHuntPool(maxVita)};
    }
    if (!(duration > 0)) continue;
    ms += duration;
    sentry = Number.isFinite(sentry) && Number.isFinite(segment.sentryMs) ? sentry + segment.sentryMs : null;
    caves.add(cave);
    parties.add(party);
    measure(ranges.mana, mana?.capMin, mana?.capMax, Math.min(duration, mana?.ms));
    measure(ranges.vita, maxVita, maxVita, duration);
  }
  return {
    caveNames:[...caves].map(name => name || 'Unknown cave'), duration:ms,
    sentryPct:ms && sentry !== null ? 100 * sentry / ms : null,
    cave:caves.size === 1 ? [...caves][0] : '',
    party:parties.size === 1 ? [...parties][0] : '',
    mana:ms > 0 && ranges.mana.ms >= ms * .95 ? ranges.mana : null,
    vita:ms > 0 && ranges.vita.ms >= ms * .95 ? ranges.vita : null,
    latest
  };
}

function bestHuntCaptureContext(rows, mode) {
  const segments = [];
  let contributed = 0;
  for (const group of capturedPartySegments(rows).values()) {
    const clock = group.reduce((a,b) => a.duration > b.duration ? a : b);
    segments.push({...clock, sentryMs:recordedSentryMs(clock)});
    if (!clock.duration) continue;
    const party = partyReadings(group);
    if (!party.length || party.length < clock.size ||
        party.some(member => member.duration !== clock.duration || !Number.isFinite(member.totalDamage))) {
      contributed = null;
    } else if (contributed !== null) {
      for (const member of party) contributed += member.totalDamage;
    }
  }
  const context = bestHuntContext(segments, mode);
  context.manaRange = recordedPoetMana(segments);
  context.partyDps = contributed !== null && context.duration > 0 ? contributed * 1000 / context.duration : null;
  return context;
}

function matchesBestHunt(context, filters) {
  if (filters.cave && context.cave.toLowerCase() !== filters.cave) return false;
  if (filters.party && context.party !== filters.party) return false;
  return ['mana', 'vita'].every(stat => {
    const selected = filters[stat], recorded = context[stat];
    return !selected || (recorded && recorded.low >= selected.low && recorded.high <= selected.high);
  });
}

function bestHuntScoreSample(results, method, metric) {
  const sample = results.slice(0, method === 'top-five' ? 5 : 1);
  const score = sample.reduce((sum, hunt) => sum + hunt[metric], 0) / sample.length;
  return {sample, score};
}

let writtenBestHuntReference;
function rememberBestHuntReference(id, room, title, frame) {
  const cave = bestHuntCave(room, title);
  if (!cave) return;
  const reference = JSON.stringify({id, cave, party:bestHuntParty(frame.roster.length, frame.partyMode),
    mana:bestHuntPool(frame.max), vita:bestHuntPool(frame.maxVita)});
  if (reference === writtenBestHuntReference) return;
  globalThis.localStorage?.setItem(bestHuntReferenceKey, reference);
  writtenBestHuntReference = reference;
}
