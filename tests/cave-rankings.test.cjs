const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

function archive() {
  const ctx = vm.createContext({});
  for (const name of ['cave-catalog', 'cave-labels', 'database', 'hunt-summary', 'previous-hunt',
    'hunt-archive-ranks', 'hunt-insights', 'table-sort', 'cave-rankings']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), ctx);
  }
  function capture(...segments) {
    const hunt = ctx.newHuntSummary('test');
    segments.forEach((fields, index) => {
      const base = {source: 'Capture', huntComplete: true, segment: String(index), damage: 0,
        duration: 1800000, room: 'TK060255', cave: 'Dragon6', lineup: 'A / B / C', size: 4,
        xp: 1000, charmXp: 250, mana: {ms: 1800000, capMin: 10e6, capMax: 10e6, mean: 1}, ...fields};
      for (const actor of ['Sonia', 'A', 'B', 'C']) ctx.addHuntRow(hunt, {...base, actor});
    });
    return ctx.caveRankingSample(ctx.summarizeHunt(hunt), hunt.segments);
  }
  return {capture, rank: ctx.rankCavesAtMana};
}

test('one sample per completed hunt, one party size, one cave tier including legacy spellings', () => {
  const {capture} = archive();
  const sample = capture({size: undefined}, {cave: 'Dragon 6'});
  assert.equal(sample.name, 'Dragon 6');
  assert.equal(sample.size, 4);
  assert.equal(sample.rankRate, 1500);
  assert.equal(sample.rate, 2000);
  for (const fields of [{duration: 900000}, {duration: 899999}, {huntComplete: false}, {cave: 'Dragon'},
    {size: 10}, {size: undefined, lineup: ''}, {cave: 'Tiger Palace'}]) {
    assert.equal(capture(fields), null);
  }
  assert.equal(capture({}, {cave: 'Dragon 5'}), null);
  assert.equal(capture({}, {size: 9}), null);
});

test('ranks independent hunts by median XP/hour within party size and the entire observed mana range', () => {
  const {capture, rank} = archive();
  const rows = [
    capture({xp: 2000, charmXp: 0}), capture({xp: 1000, charmXp: 0}),
    capture({xp: 1000000, charmXp: 0}), capture({cave: 'Ox 6', xp: 7000, charmXp: 5500}),
    capture({cave: 'Ox 7', xp: 0, charmXp: undefined}),
    capture({cave: 'Ox 8', charmXp: undefined}), capture({size: 9, cave: 'Ox 6'}),
    capture({size: 9, cave: 'Dragon 6', mana: null}), capture({cave: 'Rat 6',
      mana: {ms: 1800000, capMin: 8e6, capMax: 12e6, capMean: 10e6, mean: 1}})
  ];
  const board = rank(rows, 4, 10e6, 10, false);
  assert.deepEqual(Array.from(board.ranked, c => [c.name, c.score, c.rates.length]),
    [['Dragon 6', 4000, 3], ['Ox 6', 3000, 1], ['Ox 7', 0, 1]]);
  assert.equal(board.unranked.find(c => c.name === 'Ox 8').unknownXp, 1);
  assert.equal(board.unranked.find(c => c.name === 'Rat 6').otherMana, 1);
  const html = fs.readFileSync('IdleTK-Browser-Meter/archive.html', 'utf8');
  const charms = html.match(/<input\b[^>]*\bid="caveRankCharms"[^>]*>/)[0];
  const defaultBoard = rank(rows, 4, 10e6, 10, /\schecked(?:\s|>)/.test(charms));
  assert.equal(defaultBoard.ranked[0].name, 'Ox 6');
  assert.equal(defaultBoard.ranked.find(c => c.name === 'Ox 8').score, 2000);
  assert.equal(rank(rows, 9, 10e6, 0, false).ranked.length, 1);
  assert.equal(rank(rows, 9, 10e6, 0, false).unranked[0].unknownMana, 1);
});

test('coverage threshold, inclusive mana boundaries, alternate targets, and shared ranks', () => {
  const {capture, rank} = archive();
  const rows = [[9e6, .95], [11e6, 1], [10e6, .949], [20e6, 1]].map(([cap, coverage], i) =>
    capture({cave: 'Ox ' + (i + 1), mana: {ms: 1800000 * coverage, capMin: cap, capMax: cap, mean: 1}}));
  const board = rank(rows, 4, 10e6, 10, false);
  assert.deepEqual(Array.from(board.ranked, c => [c.name, c.rank]), [['Ox 1', 1], ['Ox 2', 1]]);
  assert.equal(board.unranked[0].unknownMana, 1);
  assert.equal(rank(rows, 4, 20e6, 0, false).ranked[0].name, 'Ox 4');
});
