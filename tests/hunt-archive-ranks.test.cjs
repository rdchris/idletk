const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function archiveModel() {
  const ctx = vm.createContext({
    rankedHuntRoster(hunt) { return hunt.roster ?? []; }
  });
  for (const file of ['table-sort', 'cave-catalog', 'cave-labels', 'hunt-archive-ranks']) {
    const script = path.join(__dirname, '..', 'IdleTK-Browser-Meter', file + '.js');
    vm.runInContext(fs.readFileSync(script, 'utf8'), ctx, {filename: script});
  }
  return ctx;
}

function entry(ctx, id, date, sentryDps, sentryDpsPerMana, ...caves) {
  const segments = new Map(caves.map((cave, i) => [i, {cave, room: 'TK060255', duration: 1000}]));
  return ctx.huntArchiveEntry({id, date, ended: date + 100, sentryDps, sentryDpsPerMana}, segments);
}

test('recent hunts keep the five latest captures and show ranks against the full cave history', () => {
  const ctx = archiveModel();
  const entries = [
    entry(ctx, 'old-winner', 1, 1000, 100, 'Dragon 6'),
    entry(ctx, 'tied-a', 2, 900, 120, 'Dragon 6'),
    entry(ctx, 'tied-b', 3, 900, 250, 'Dragon 6'),
    entry(ctx, 'lower', 4, 800, 360, 'Dragon 6'),
    entry(ctx, 'other-tier', 5, 2000, 80, 'Dragon 5'),
    entry(ctx, 'unmeasured', 6, null, null, 'Dragon 6'),
    entry(ctx, 'latest', 7, 950, 90, 'dragon6')
  ];
  const result = ctx.buildHuntArchive(entries);
  assert.deepEqual(Array.from(result.recent, hunt => hunt.id), ['latest', 'unmeasured', 'other-tier', 'lower', 'tied-b']);
  assert.deepEqual(Array.from(result.recent, hunt => hunt.caveRank), [2, null, 1, 5, 3]);
  assert.equal(result.recent[0].caveRankedCount, 5);
  const dragon = result.caves.find(cave => cave.key === 'dragon 6');
  assert.deepEqual(Array.from(dragon.hunts, hunt => hunt.caveRank), [1, 2, 3, 3, 5, null]);
  assert.deepEqual(Array.from(ctx.sortHuntArchive(dragon.hunts, 'sentryDpsPerMana'), hunt => hunt.id),
    ['lower', 'tied-b', 'tied-a', 'old-winner', 'latest', 'unmeasured']);
  assert.deepEqual(Array.from(ctx.sortHuntArchive(dragon.hunts, 'sentryDpsPerMana', false), hunt => hunt.id),
    ['latest', 'old-winner', 'tied-a', 'tied-b', 'lower', 'unmeasured']);
  assert.equal(dragon.hunts[0].id, 'old-winner');
});

test('multi-cave captures are visible in every visited cave and cannot set a cave rank', () => {
  const ctx = archiveModel();
  const mixed = entry(ctx, 'mixed', 3, 9000, 1700, 'Dragon 6', 'Dragon 5');
  const caveOnly = entry(ctx, 'single', 2, 1, 0.5, 'Dragon 5', 'dragon5');
  const excluded = {...entry(ctx, 'palace', 1, 5000, 100, 'Tiger Palace'), excluded: true};
  const {recent, caves} = ctx.buildHuntArchive([mixed, caveOnly, excluded]);
  assert.equal(recent[0].caveRank, null);
  assert.equal(recent[0].caveKey, null);
  assert.match(recent[0].caveName, /Dragon 6.*Dragon 5/);
  assert.equal(recent[1].caveRank, 1);
  assert.equal(recent[2].caveRank, null);
  assert.deepEqual(Array.from(caves, cave => [cave.name, cave.hunts.length, cave.rankedCount]),
    [['Dragon 5', 2, 1], ['Dragon 6', 1, 0], ['Tiger Palace', 1, 0]]);
});

test('rebuilding after a stronger hunt changes the preceding cave ranks', () => {
  const ctx = archiveModel();
  const first = entry(ctx, 'first', 1, 900, 100, 'Dragon 6');
  const second = entry(ctx, 'second', 2, 1000, 90, 'Dragon 6');
  assert.equal(ctx.buildHuntArchive([first]).recent[0].caveRank, 1);
  const {recent} = ctx.buildHuntArchive([first, second]);
  assert.deepEqual(Array.from(recent, hunt => [hunt.id, hunt.caveRank, hunt.caveRankedCount]),
    [['second', 1, 2], ['first', 2, 2]]);
});
