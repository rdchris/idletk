const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function archiveModel() {
  const ctx = vm.createContext({});
  for (const file of ['hunt-summary','table-sort', 'cave-catalog', 'cave-labels', 'previous-hunt','hunt-archive-ranks']) {
    const script = path.join(__dirname, '..', 'IdleTK-Browser-Meter', file + '.js');
    vm.runInContext(fs.readFileSync(script, 'utf8'), ctx, {filename: script});
  }
  ctx.rankedHuntRoster = hunt => hunt.roster ?? [];
  return ctx;
}

function entry(ctx, id, date, sentryDps, sentryDpsPerMana, ...caves) {
  const segments = new Map(caves.map((cave, i) => [i, {cave, room: 'TK060255', duration: 1000}]));
  return ctx.huntArchiveEntry({id, date, ended: date + 100, ms:1200000, complete: true, sentryDps, sentryDpsPerMana}, segments);
}

test('same-cave reports show the five newest finishes up to the selected hunt with full-history ranks', () => {
  const ctx = archiveModel();
  const entries = [
    entry(ctx, 'old-winner', 1, 1000, 100, 'Dragon 6'),
    entry(ctx, 'tied-a', 2, 900, 120, 'Dragon 6'),
    entry(ctx, 'tied-b', 3, 900, 250, 'Dragon 6'),
    entry(ctx, 'lower', 4, 800, 360, 'Dragon 6'),
    entry(ctx, 'other-tier', 5, 2000, 80, 'Dragon 5'),
    entry(ctx, 'unmeasured', 6, null, null, 'Dragon 6'),
    entry(ctx, 'latest', 7, 950, 90, 'dragon6'),
    {...entry(ctx, 'live', 8, 50, 10, 'Dragon 5'), complete: false},
    entry(ctx, 'mixed', 9, 70, 20, 'Dragon 5', 'Dragon 6'),
    entry(ctx, 'unknown', 10, 50, 10, 'Unknown cave')
  ];
  const result = ctx.buildHuntArchive(entries,'latest');
  const {recent} = result.recentScopes.cave;
  assert.deepEqual(Array.from(recent, hunt => hunt.id), ['latest', 'unmeasured', 'lower', 'tied-b', 'tied-a']);
  assert.deepEqual(Array.from(recent, hunt => hunt.caveRank), [2, null, 5, 3, 3]);
  assert.equal(recent[0].caveRankedCount, 5);
  assert.deepEqual(Array.from(result.recentScopes.all.recent, hunt => hunt.id),
    ['latest', 'unmeasured', 'other-tier', 'lower', 'tied-b']);
  const dragon = result.caves.find(cave => cave.key === 'dragon 6');
  assert.deepEqual(Array.from(dragon.hunts, hunt => hunt.caveRank), [1, 2, 3, 3, 5, null, null]);
  assert.deepEqual(Array.from(ctx.sortHuntArchive(dragon.hunts, 'sentryDpsPerMana'), hunt => hunt.id),
    ['lower', 'tied-b', 'tied-a', 'old-winner', 'latest', 'mixed', 'unmeasured']);
  assert.deepEqual(Array.from(ctx.sortHuntArchive(dragon.hunts, 'sentryDpsPerMana', false), hunt => hunt.id),
    ['mixed', 'latest', 'old-winner', 'tied-a', 'tied-b', 'lower', 'unmeasured']);
  assert.equal(dragon.hunts[0].id, 'old-winner');
});

test('multi-cave captures are visible in every visited cave and cannot set a cave rank', () => {
  const ctx = archiveModel();
  const mixed = entry(ctx, 'mixed', 3, 9000, 1700, 'Dragon 6', 'Dragon 5');
  const caveOnly = entry(ctx, 'single', 2, 1, 0.5, 'Dragon 5', 'dragon5');
  const excluded = {...entry(ctx, 'palace', 1, 5000, 100, 'Tiger Palace'), excluded: true};
  const {recentScopes, caves} = ctx.buildHuntArchive([mixed, caveOnly, excluded]);
  assert.deepEqual(Array.from(recentScopes.all.recent, hunt => [hunt.id, hunt.caveName]),
    [['mixed', 'Dragon 6 / Dragon 5'], ['single', 'Dragon 5'], ['palace', 'Tiger Palace']]);
  assert.equal(recentScopes.cave.recent.length, 0);
  assert.deepEqual(Array.from(ctx.buildHuntArchive([excluded]).recentScopes.cave.recent, hunt => [hunt.id, hunt.caveRank]), [['palace', null]]);
  assert.deepEqual(Array.from(caves, cave => [cave.name, cave.hunts.length, cave.rankedCount]),
    [['Dragon 5', 2, 1], ['Dragon 6', 1, 0], ['Tiger Palace', 1, 0]]);
});

test('rebuilding after a stronger hunt changes the preceding cave ranks', () => {
  const ctx = archiveModel();
  const first = entry(ctx, 'first', 1, 900, 100, 'Dragon 6');
  const second = entry(ctx, 'second', 2, 1000, 90, 'Dragon 6');
  assert.equal(ctx.buildHuntArchive([first]).recentScopes.cave.recent[0].caveRank, 1);
  const {recent} = ctx.buildHuntArchive([first, second]).recentScopes.cave;
  assert.deepEqual(Array.from(recent, hunt => [hunt.id, hunt.caveRank, hunt.caveRankedCount]),
    [['second', 1, 2], ['first', 2, 2]]);
});

test('five-run windows use earlier completed, single-cave, same-size hunts even when a metric is missing', () => {
  const ctx=archiveModel();
  const make=(id,start,options={})=>({...entry(ctx,id,start,100,20,'Dragon 6'),
    started:start,ended:start+10,size:4,complete:true,...options});
  const history=Array.from({length:7},(_,i)=>make('prior'+i,100*i));
  history[5].sentryDpsPerMana=null;
  const result=ctx.buildHuntArchive([...history,make('other-size',701,{size:9}),make('unfinished',702,{complete:false}),
    make('excluded',703,{excluded:true}),make('overlap',704,{ended:801}),make('now',800)]);
  const run=result.caves[0].hunts.find(r=>r.id==='now');
  assert.deepEqual(Array.from(run.previous,h=>h.id),['prior2','prior3','prior4','prior5','prior6']);
  assert.equal(run.previous[3].sentryDpsPerMana,null);
});

test('recruit theory compares covered damage on one party clock and omits short samples', () => {
  const ctx=archiveModel(),groups=[
    {actor:'A',ms:120000,actual:20,expected:10,basis:'Saved forecast'},
    {actor:'B',ms:60000,actual:10,expected:20,basis:'Default scenario'},
    {actor:'C',ms:1200,actual:999,expected:1,basis:'Default scenario'}];
  const result=ctx.archiveTheoryResult({groups},120000);
  assert.equal(result.actual,25);assert.equal(result.expected,20);
  assert.deepEqual(Array.from(result.names),['A','B']);
  assert.equal(ctx.archiveTheoryResult({groups:[]},120000),null);
});

test('the finished hunt compares with nine preceding same-tier finishes across party sizes, including missing readings',()=>{
  const ctx=archiveModel();
  const run=(id,n,cave='Dragon 6',extra={})=>({...entry(ctx,id,n*100,200,50,cave),
    started:n*100-50,ended:n*100,size:n%2?4:9,...extra});
  const hunts=Array.from({length:12},(_,i)=>run('h'+i,i+1));
  hunts.push(run('other',10,'Dragon 5'),run('unfinished',10,'Dragon 6',{complete:false}),
    run('overlap',11,'Dragon 6',{ended:1195}),run('newer',13,'Dragon 5'));
  hunts[4].sentryDps=null;
  const result=ctx.buildHuntArchive(hunts,'h11');
  assert.equal(result.latest.id,'h11');
  assert.deepEqual(Array.from(result.recentScopes.cave.prior,h=>h.id),['h10','h9','h8','h7','h6','h5','h4','h3','h2']);
  assert.deepEqual(Array.from(result.recentScopes.all.prior,h=>h.id),['h10','h9','other','h8','h7','h6','h5','h4','h3']);
  assert.equal(ctx.buildHuntArchive(hunts).latest.id,'newer');
  assert.equal(ctx.buildHuntArchive([run('palace',1,'Tiger Palace',{excluded:true})]).recentScopes.all.prior.length,0);
});
