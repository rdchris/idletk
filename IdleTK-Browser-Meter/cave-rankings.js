// The XP and mana on a capture segment are shared by every member.
// Start from the archive's deduplicated whole-hunt summary.
function caveRankingSample(hunt, segments) {
  if (hunt.excluded || !hunt.complete || !qualifiesLeaderboardDuration(hunt.ms)) return null;
  let size, name, key;
  for (const segment of segments.values()) {
    if (!(segment.duration > 0 || segment.xp > 0 || segment.hasDamage)) continue;
    const count = segment.size === undefined && segment.lineup
      ? segment.listed.size + 1 : segment.size;
    if ((count !== 4 && count !== 9) || (size && size !== count)) return null;
    const cave = exactRoomCave(segment.room, segment.cave);
    if (!cave) return null;
    const label = archiveCaveName(cave);
    if (key && key !== label.toLowerCase()) return null;
    size = count;
    name = label;
    key = label.toLowerCase();
  }
  if (!key) return null;
  const {ended, rate, rankRate} = hunt;
  const {cap,low,high}=hunt.xpSample??hunt;
  const measured = Number.isFinite(cap) && Number.isFinite(low) && low > 0 &&
    Number.isFinite(high) && high >= low;
  return {size, key, name, ended, cap: measured ? cap : null, low, high, rate, rankRate};
}

function rankCavesAtMana(samples, size, target, tolerance, includeCharms) {
  const caves = new Map(), margin = target * tolerance / 100;
  for (const sample of samples) {
    if (sample.size !== size) continue;
    let cave = caves.get(sample.key);
    if (!cave) {
      cave = {key: sample.key, name: sample.name, rates: [], low: Infinity, high: -Infinity,
        otherMana: 0, unknownMana: 0, unknownXp: 0};
      caves.set(cave.key, cave);
    }
    if (sample.cap === null) { cave.unknownMana++; continue; }
    if (!(target > 0) || sample.low < target - margin || sample.high > target + margin) {
      cave.otherMana++;
      if (!cave.nearest || Math.abs(sample.cap - target) < Math.abs(cave.nearest.cap - target)) {
        cave.nearest = sample;
      }
      continue;
    }
    const rate = includeCharms ? sample.rate : sample.rankRate;
    if (!Number.isFinite(rate) || rate < 0) { cave.unknownXp++; continue; }
    cave.rates.push(rate);
    cave.low = Math.min(cave.low, sample.low);
    cave.high = Math.max(cave.high, sample.high);
  }
  const ranked = [], unranked = [];
  for (const cave of caves.values()) {
    if (cave.rates.length) {
      cave.score = median(cave.rates);
      ranked.push(cave);
    } else unranked.push(cave);
  }
  ranked.sort((a, b) => b.score - a.score || ledgerCollator.compare(a.name, b.name));
  ranked.forEach((cave, index) => {
    cave.rank = index && cave.score === ranked[index - 1].score ? ranked[index - 1].rank : index + 1;
  });
  unranked.sort((a, b) => ledgerCollator.compare(a.name, b.name));
  return {ranked, unranked};
}

function caveManaRange(low, high) {
  return low === high ? lineupNumber(low) : lineupNumber(low) + ' \u2013 ' + lineupNumber(high);
}

function showCaveRankBoard(root, board) {
  root.replaceChildren();
  const caveLink = (parent, cave) => {
    const link = lineupElement(parent, 'a', 'caveRankLink', cave.name);
    link.href = caveArchiveUrl(cave.key);
  };
  if (board.ranked.length) {
    const wrap = lineupElement(root, 'div', 'tablewrap');
    const table = lineupElement(wrap, 'table');
    const header = lineupElement(lineupElement(table, 'thead'), 'tr');
    for (const label of ['Rank', 'Cave', 'Median XP/hour', 'Hunts', 'Observed max mana']) {
      lineupElement(header, 'th', '', label).scope = 'col';
    }
    const body = lineupElement(table, 'tbody');
    for (const cave of board.ranked) {
      const row = lineupElement(body, 'tr');
      lineupElement(row, 'td', '', '#' + cave.rank);
      caveLink(lineupElement(row, 'th'), cave);
      lineupElement(row, 'td', 'caveRankPace', lineupNumber(cave.score));
      lineupElement(row, 'td', '', String(cave.rates.length));
      lineupElement(row, 'td', '', caveManaRange(cave.low, cave.high));
    }
  } else {
    lineupElement(root, 'p', '', board.unranked.length
      ? 'No hunts match this mana range and XP setting.'
      : 'No qualifying completed hunts for this party size.');
  }
  if (!board.unranked.length) return;
  const details = lineupElement(root, 'details', 'caveRankMissing');
  lineupElement(details, 'summary', '', 'Unranked caves (' + board.unranked.length + ')');
  const list = lineupElement(details, 'ul');
  for (const cave of board.unranked) {
    const item = lineupElement(list, 'li');
    caveLink(item, cave);
    const reasons = [[cave.otherMana, 'outside mana range'], [cave.unknownMana, 'without verified mana'],
      [cave.unknownXp, 'without the selected XP measurement']];
    item.append(' \u00b7 ' + reasons.filter(([n]) => n).map(([n, why]) => n + ' ' + why).join(', '));
    if (cave.nearest) item.append('. The nearest hunt recorded ' +
      caveManaRange(cave.nearest.low, cave.nearest.high) + ' max mana.');
  }
}

function setupCaveRankings() {
  const page = $('cave-rankings'), input = $('caveRankMana'), tolerance = $('caveRankTolerance');
  const charms = $('caveRankCharms'), status = $('caveRankStatus');
  let samples = [], latest = null, request = 0;
  function render() {
    const automatic = input.value === '' && !input.validity.badInput;
    const target = automatic ? latest : input.valueAsNumber;
    const valid = Number.isSafeInteger(target) && target > 0;
    const percent = Number(tolerance.value), margin = target * percent / 100;
    if (valid) {
      const basis = automatic ? 'Latest recorded hunt' : 'Selected target';
      status.textContent = basis + ' \u00b7 ' + lineupNumber(target) + ' max mana. ' +
        (percent ? 'Matching ' + lineupNumber(Math.ceil(target - margin)) + ' to ' +
          lineupNumber(Math.floor(target + margin)) + '.' : 'Matching this exact max mana.');
    } else {
      status.textContent = automatic ? 'Awaiting a hunt with recorded max mana. You can also enter a target.'
        : 'Enter a positive whole number for max mana.';
    }
    for (const [size, id] of [[4, 'caveRankFour'], [9, 'caveRankNine']]) {
      const root = $(id);
      if (!valid && !automatic) { root.replaceChildren(); continue; }
      showCaveRankBoard(root, rankCavesAtMana(samples, size, target, percent, charms.checked));
    }
  }
  async function refresh() {
    if (page.hidden) return;
    const version = ++request, next = [];
    status.textContent = 'Reading completed hunts\u2026';
    await visitHuntSummaries((hunt, segments) => {
      const sample = caveRankingSample(hunt, segments);
      if (sample) next.push(sample);
    }, true, {includeExcluded: false});
    if (request !== version) return;
    samples = next;
    const newest = samples.reduce((best, sample) =>
      sample.cap !== null && (!best || sample.ended > best.ended) ? sample : best, null);
    latest = newest ? Math.round(newest.cap) : null;
    input.placeholder = latest ? String(latest) : 'Latest recorded';
    render();
  }
  const reload = () => refresh().catch(fail);
  $('refresh').addEventListener('click', reload);
  archiveCheckpoints.addEventListener('message', ({data}) => {
    if (data?.finished || (data?.changedHunts?.length && !Object.hasOwn(data, 'liveHunt'))) reload();
  });
  input.oninput = tolerance.onchange = charms.onchange = render;
  return reload;
}
