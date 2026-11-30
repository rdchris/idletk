const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

test('the meter keeps the four newest finishes and the best measured DPS for the exact cave tier', async () => {
  const hunts = [];
  const ctx = vm.createContext({
    BroadcastChannel: class {},
    partyCheckpointChannel: 'checkpoints',
    visitHuntSummaries: async (visit, capturedOnly, options) => {
      assert.equal(capturedOnly, true);
      assert.equal(options.includeExcluded, false);
      for (const [hunt, segments] of hunts) visit(hunt, segments);
    }
  });
  for (const name of ['cave-catalog', 'cave-labels', 'previous-hunt', 'hunt-archive-ranks', 'meter-cave-history']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), ctx);
  }
  function add(id, ended, dps, caves = ['Dragon 6'], overrides = {}) {
    const segments = new Map(caves.map((cave, i) => [i, {cave, room: 'TK060255', duration: 80000}]));
    hunts.push([{id, ended, sentryDps: dps, ms: 80000, complete: true, ...overrides}, segments]);
  }
  add('old-best', 1, 1200);
  add('older', 2, 400);
  add('third', 3, 800);
  add('second', 4, 0);
  add('unmeasured', 5, null);
  add('latest', 6, 750, ['dragon6']);
  add('lower-tier', 7, 4000, ['Dragon 5']);
  add('mixed', 8, 3500, ['Dragon 6', 'Dragon 5']);
  add('partial', 9, 4000, undefined, {complete: false});
  add('excluded', 10, 5000, undefined, {excluded: true});
  add('displayed', 11, 3300);
  const read = () => ctx.readMeterCaveHistory('dragon 6', 'displayed');
  const history = await read();
  assert.deepEqual(Array.from(history.recent, r => r.id), ['latest', 'unmeasured', 'second', 'third']);
  assert.equal(history.best.id, 'old-best');
  add('new-tied-best', 12, 1200);
  const tied = await read();
  assert.equal(tied.best.id, tied.recent[0].id);
  assert.equal(tied.best.id, 'new-tied-best');
  hunts.splice(0);
  add('no-reading', 1, null);
  assert.equal((await read()).best, null);
  add('measured-zero', 2, 0);
  assert.equal((await read()).best.id, 'measured-zero');
});
