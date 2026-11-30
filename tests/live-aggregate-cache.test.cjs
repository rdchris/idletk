const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function meter() {
  let now = 0, paints = 0;
  const controls = new Map();
  const context = vm.createContext({
    $: id => {
      if (!controls.has(id)) controls.set(id, {
        value: '', options: [], setAttribute() {}, closest() {},
        replaceChildren(...options) { this.options = options; }
      });
      return controls.get(id);
    },
    localStorage: {getItem: () => null},
    window: {addEventListener() {}},
    document: {hidden: true, addEventListener() {}},
    performance: {now: () => now},
    Option: class { constructor(_, value) { this.value = value; } },
    setInterval() {}, mountDamageViews() {}, sortableTable() {},
    context: '', currentCaveTitle: () => 'Dragon 6', huntKills: 0, huntXp: 0,
    liveSentryMs: time => time, sentryPartyTotals: time => ({damage:0,ms:time}),
    drawShareRing: () => { paints++; return () => undefined; }
  });
  for (const file of ['database.js', 'research.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', file), 'utf8'), context);
  }
  return {
    advance: ms => { now += ms; },
    run: source => vm.runInContext(source, context),
    paints: () => paints
  };
}

test('clock ticks reuse live aggregates and share rings until another hit arrives', () => {
  const ui = meter();
  ui.run("startTimer(); selected='Sonia'; remember({actor:'Sonia',side:'Outgoing',skill:'Direct',amount:100})");
  ui.advance(1000);
  ui.run("const first=snapshot(false), view=damageView(first.rows,'Outgoing'); pie('partyPie',view.party,view.total,'actor',()=>{})");
  ui.advance(1000);
  assert.equal(ui.run("const tick=snapshot(false); damageView(tick.rows,'Outgoing')===view"), true);
  assert.equal(ui.run("rate(view.total,tick.elapsed)"), 50);
  ui.run("pie('partyPie',view.party,view.total,'actor',()=>{})");
  assert.equal(ui.paints(), 1);

  ui.run("remember({actor:'Sonia',side:'Outgoing',skill:'Direct',amount:100}); const next=damageView(snapshot(false).rows,'Outgoing')");
  assert.equal(ui.run("next.total"), 200);
  assert.equal(ui.run("next.skillsFor('Sonia')[0].damage"), 200);
  ui.run("pie('partyPie',next.party,next.total,'actor',()=>{})");
  assert.equal(ui.paints(), 2);
});
