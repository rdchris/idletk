const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function view() {
  const elements = new Map(), channels = new Map();
  const element = tag => ({
    tag, children: [], textContent: '',
    append(child) { this.children.push(child); },
    replaceChildren() { this.children.length = 0; },
    setAttribute(name, value) { this[name] = value; },
    focus() { this.focused = true; },
    scrollIntoView() { this.scrolled = true; }
  });
  const $ = id => {
    if (!elements.has(id)) elements.set(id, element(id));
    return elements.get(id);
  };
  const env = vm.createContext({
    $, document: {createElement: element}, format: String, fail: error => { throw error; },
    loadCaveArt: async caves => new Map(caves.map(name => [name, 'data:image/png;base64,terrain'])),
    loadLineupProfiles: async () => {},
    memberAvatar: (member, profile, frame, align) => ({portrait: member.portrait, frame, align}),
    setTimeout: callback => setImmediate(callback), clearTimeout: clearImmediate,
    BroadcastChannel: class { constructor(name) { channels.set(name, this); } }
  });
  for (const name of ['database', 'table-sort', 'cave-catalog', 'cave-labels', 'hunt-summary',
    'hunt-lineups', 'hunt-archive-ranks', 'hunt-search', 'hunt-history']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), env);
  }
  function capture(id, date, damage, cap, cave) {
    const hunt = env.newHuntSummary(id);
    for (const [actor, role, amount] of [['Sonia','Player',damage * .6],['Ari','Mage',damage * .4]]) {
      env.addHuntRow(hunt, {id: id + '|' + actor, hunt: id, segment: id, actor, role,
        portrait: 'data:image/png;base64,' + actor, room: 'TK060255', cave, weapon:'staff', damage:amount,
        archiveSentryOnly: true, source: 'Capture', sentryRoom: true, duration:1000, date,
        mana: {capMin: cap, capMax: cap, mean: cap, ms: 1000}});
    }
    return hunt;
  }
  return {env, $, channels, capture};
}

test('cave route renders standing lineups, sorts by both DPS metrics and reranks after a saved hunt', async () => {
  const {env, $, channels, capture} = view();
  const hunts = [
    capture('a', 1000, 120, 4e6, 'Dragon 6'),
    capture('b', 2000, 60, 1e6, 'Dragon 6'),
    capture('c', 3000, 150, 2e6, 'Dragon 5')
  ];
  env.visitHuntSummaries = async visit => hunts.forEach(h => visit(env.summarizeHunt(h),h.segments));
  await env.openHuntArchive();
  assert.equal($('archiveCaves').children.length, 2);
  assert.equal($('archiveCavePanel').hidden, true);
  const recent = () => $('archiveRecentHunts').children;
  const meta = card => card.children[0].children;
  assert.equal(meta(recent()[0])[0].textContent, 'Dragon 5');
  assert.equal(meta(recent()[1])[2].textContent, 'Cave rank #2 of 2');
  const dragonMember = recent()[1].children[1].children[1].children[0].children[1];
  assert.deepEqual(dragonMember.children.map(label => label.textContent), ['Party #1', 'Own #2/2']);
  const scores = recent()[1].children[2].children[1].children[2].children;
  assert.deepEqual(scores.map(row => row.children.map(cell => cell.textContent)),
    [['Sonia','36','#2'], ['Ari','24','#2']]);
  const stages = recent()[0].children[1].children;
  assert.deepEqual(stages.map(item => item.className), ['archiveCaveArt', 'archiveParty']);
  assert.equal(stages[0].children[0].src, 'data:image/png;base64,terrain');
  assert.deepEqual(stages[1].children.map(member => member.children[0].children[0].portrait),
    ['data:image/png;base64,Sonia', 'data:image/png;base64,Ari']);
  for (const member of stages[1].children) {
    const avatar = member.children[0].children[0];
    assert.deepEqual([avatar.frame, avatar.align], [128, 'bottom']);
  }

  await env.openHuntArchive($('archiveCaves').children[1].href.split('/')[1]);
  assert.equal($('archiveCaveTitle').textContent, 'Dragon 6');
  const listDps = () => $('archiveCaveHunts').children.map(card => meta(card)[2].children[0].children[1].textContent);
  assert.deepEqual(listDps(), ['120', '60']);
  $('archiveHuntSort').onchange({target:{value:'sentryDpsPerMana'}});
  assert.deepEqual(listDps(), ['60', '120']);

  hunts.push(capture('d', 4000, 180, 3e6, 'Dragon 6'));
  channels.get('idletk-party-checkpoints').onmessage({data:{finished:true}});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(meta(recent()[0])[2].textContent, 'Cave rank #1 of 3');
  assert.equal(meta(recent()[2])[2].textContent, 'Cave rank #3 of 3');
  assert.deepEqual(listDps(), ['180', '60', '120']);
});
