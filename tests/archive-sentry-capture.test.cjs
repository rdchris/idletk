const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadArchive() {
  const roomNames = new Map();
  const sentryMaps = new Map([['ordinary', false], ['sentry', true]]);
  const live = {people: new Map([['Recruit', {portrait: 'data:image/png;base64,model'}]])};
  const env = vm.createContext({
    crypto, structuredClone, roomNames, sentryMaps, live, catalogSentryRoom: () => null,
    currentCaveTitle: () => 'Rat 3', setInterval() {}, $: () => ({})
  });
  for (const file of ['database.js', 'cave-catalog.js', 'cave-labels.js', 'hunt-insights.js', 'hunt-summary.js', 'performance.js', 'journal.js', 'shared-store.js']) {
    vm.runInContext(readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), env);
  }
  return env;
}

test('archive retains whole-cave timing and XP and standard DPS while rating only Sentry Room damage', () => {
  const env = loadArchive();
  const result = vm.runInContext(`
    const report = huntMeasurements('hunt');
    context='ordinary'; segmentXp=800;
    const actor=benchActor('Recruit');
    actor.damage=9000; actor.supportDamage=200; actor.hits=4;
    actor.stats.skills.Swing={damage:9000,hits:4};
    actor.other={enemy:{damage:100}};
    const outside=segmentRecords(8000)[0];
    report.add(outside);
    const liveDamage=actor.damage;
    const liveSkillDamage=actor.stats.skills.Swing.damage;

    context='sentry|ordinary'; segmentId='second'; began=8000; segmentXp=200;
    actor.damage=1000; actor.supportDamage=200; actor.hits=4;
    actor.stats.skills.Swing.damage=1000;
    const inside=segmentRecords(10000)[0];
    report.add(inside);
    const hunt=newHuntSummary('hunt');
    addHuntRow(hunt,compactEvidenceRow(outside)); addHuntRow(hunt,compactEvidenceRow(inside));
    ({outside,inside,liveDamage,liveSkillDamage,report:report.finish().report,summary:summarizeHunt(hunt)})
  `, env);
  assert.equal(result.outside.duration, 8000);
  assert.equal(result.outside.cave, 'Rat 3');
  assert.equal(result.outside.damage, 0);
  assert.equal(result.outside.supportDamage, 0);
  assert.equal(result.outside.hits, 0);
  assert.equal(result.outside.stats, undefined);
  assert.equal(result.outside.other, undefined);
  assert.equal(result.liveDamage, 9000);
  assert.equal(result.liveSkillDamage, 9000);
  assert.equal(result.inside.portrait, 'data:image/png;base64,model');
  assert.equal(result.inside.stats.skills.Swing.damage, 1000);
  assert.equal(result.report.duration, 10000);
  assert.equal(result.report.xp, 1000);
  assert.equal(result.report.total, 1000);
  assert.equal(result.report.damageMs, 2000);
  assert.equal(result.report.sentryMs, 2000);
  assert.equal(result.outside.standardDamage, 9000);
  assert.equal(result.summary.standardDps, 1000);
  assert.equal(result.summary.dps, 500);
  assert.equal(result.summary.sentryDps, 500);
  assert.equal(result.summary.cave, 'Rat 3');
});

test('legacy shared batches and unverified rooms cannot put full-hunt damage back into the archive', () => {
  const env = loadArchive();
  const legacy = '{"format":"idletk-shared-hunts","version":1}\n["profiles",{"name":"Old"}]\n';
  assert.equal(env.parseShareBatch(legacy).length, 0);
  assert.equal(env.sentryArchiveRun({source:'Capture', damage:100, sentryRoom:true}), null);
  const row = env.sentryArchiveRun({archiveSentryOnly:true, source:'Capture', duration:3000, room:'unknown',
    damage:700, rawDamage:750, contributed:30, stats:{}, other:[]});
  assert.equal(row.duration, 3000);
  assert.equal(row.damage, 0);
  assert.equal(row.rawDamage, 0);
  assert.equal(row.contributed, undefined);
  assert.equal(row.stats, undefined);
  assert.equal(env.archiveDamageMs(row), 0);
});

test('the completed hunt retains its own closing XP bar through checkpoints, sharing and compact history', () => {
  const env = loadArchive();
  const closing = vm.runInContext(`
    context='sentry|ordinary'; busy=true;
    benchActor('Recruit'); benchActor('Sonia');
    live.xpBar={size:120000,remaining:0};
    rotateSegment(60000,true,true);
    live.xpBar={size:300000,remaining:250000};
    [...pendingSegments.values()][0]
  `, env);
  assert.equal(closing.filter(r => r.endXpBar).length, 1);
  const final = closing.find(r => r.huntComplete);
  const checkpoint = {...final, duration:65000, huntComplete:false, endXpBar:undefined};
  for (const merge of [env.mergeRunCheckpoint,env.sharedRun]) {
    for (const [a,b] of [[checkpoint,final],[final,checkpoint]]) {
      const hunt = env.newHuntSummary('test');
      env.addHuntRow(hunt, env.compactEvidenceRow(merge(a,b)));
      const summary = env.summarizeHunt(hunt);
      assert.equal(summary.ms, 65000);
      assert.deepEqual({...summary.endXpBar}, {size:120000,remaining:0});
    }
  }
  const older = env.newHuntSummary('older');
  env.addHuntRow(older, env.compactEvidenceRow({...final, endXpBar:undefined}));
  assert.equal(env.summarizeHunt(older).endXpBar, undefined);
});
