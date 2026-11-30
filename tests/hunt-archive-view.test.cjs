const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function view() {
  const elements = new Map(), channels = new Map();
  const element = tag => ({
    tag, children: [], textContent: '', style:{setProperty(k,v){this[k]=v;}},
    append(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    addEventListener() {},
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
    loadLineupProfiles: async () => {},
    memberAvatar: (member, profile, align, bag) => ({portrait: member.portrait, align,bag}),
    soniaBagBadge:()=>element('bag'), tierRecord:async()=>null, simReviewVersion:1,reviewSimHunt:async()=>({groups:[]}),
    setTimeout: callback => setImmediate(callback), clearTimeout: clearImmediate,
    BroadcastChannel: class { constructor(name) { channels.set(name, this); } }
  });
  for (const name of ['database', 'table-sort', 'cave-catalog', 'cave-labels', 'cave-art','previous-hunt','hunt-summary',
    'hunt-lineups', 'hunt-archive-ranks', 'hunt-search', 'hunt-history', 'hunt-leaderboard']) {
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/' + name + '.js', 'utf8'), env);
  }
  env.loadCaveArt=async caves=>new Map(caves.map(name=>[name,{rooms:[{ground:'data:image/png;base64,terrain'}],monster:'data:image/png;base64,monster'}]));
  function capture(id, date, damage, cap, cave, duration=1000) {
    const hunt = env.newHuntSummary(id);
    for (const [actor, role, amount] of [['Sonia','Player',damage * .6],['Ari','Mage',damage * .4]]) {
      env.addHuntRow(hunt, {id: id + '|' + actor, hunt: id, segment: id, actor, role,
        portrait: 'data:image/png;base64,' + actor, room: 'TK060255', cave, weapon:'staff', damage:amount,
        archiveSentryOnly: true, source: 'Capture', sentryRoom: true, duration, date, size:4,huntComplete:true,
        mana: {capMin: cap, capMax: cap, mean: cap, ms: duration}});
    }
    return hunt;
  }
  return {env, $, channels, capture};
}

test('the open party leaderboard reranks on each committed hunt and loads missed finishes when reopened', async () => {
  const {env, $, channels, capture} = view();
  const hunts = [], table = $('rankTable'), board = $('leaderboard');
  let reads = 0;
  env.visitHuntSummaries = async visit => {
    reads++;
    for (const hunt of hunts) visit(env.summarizeHunt(hunt), hunt.segments);
  };
  env.rankHuntCard = h => h.id;
  board.open = true;
  $('history').hidden = true;
  $('huntMetric').value = 'dps';
  $('rankOrder').value = 'rank';
  const checkpoint = async data => {
    channels.get('idletk-party-checkpoints').onmessage({data});
    await new Promise(resolve => setImmediate(resolve));
  };
  hunts.push(capture('exact', 1, 100, 1e6, 'Dragon 6', 600000));
  await checkpoint({changedHunts:['exact'], liveHunt:'exact', finished:false});
  assert.equal(reads, 0);
  await checkpoint({changedHunts:['exact'], liveHunt:null, finished:true});
  assert.deepEqual(table.children, ['exact']);
  hunts.push(capture('under', 2, 999, 1e6, 'Dragon 6', 599999));
  await checkpoint({changedHunts:['under'], liveHunt:null, finished:true});
  assert.equal(reads, 2);
  assert.deepEqual(table.children, ['exact']);
  hunts.push(capture('imported', 3, 200, 1e6, 'Dragon 6', 600000));
  await checkpoint({changedHunts:['imported']});
  assert.deepEqual(table.children, ['imported','exact']);
  board.open = false;
  hunts.push(capture('latest', 4, 300, 1e6, 'Dragon 6', 600000));
  await checkpoint({changedHunts:['latest'], liveHunt:null, finished:true});
  assert.equal(reads, 3);
  board.open = true;
  board.ontoggle();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(table.children, ['latest','imported','exact']);
});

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
  const meta = card => card.children[0].children[0].children;
  assert.equal(meta(recent()[0])[0].textContent, 'Dragon 5');
  assert.equal(meta(recent()[1])[2].textContent, 'Cave rank #2 of 2');
  const dragonMember = recent()[1].children[1].children[0].children[1].children[0].children[1];
  assert.deepEqual(dragonMember.children.map(label => label.textContent), ['Party #1', 'Own #2/2']);
  const scores = recent()[1].children[4].children[1].children[2].children;
  assert.deepEqual(scores.map(row => row.children.map(cell => cell.textContent)),
    [['Sonia','36','36','#2'], ['Ari','24','24','#2']]);
  const stage=recent()[0].children[1],stages=stage.children[0].children;
  assert.deepEqual(stages.map(item => item.className), ['archiveMonster', 'archiveParty']);
  assert.equal(stages[0].children[0].src, 'data:image/png;base64,monster');
  assert.match(stage.style['--cave-ground'],/terrain/);
  const trends=recent()[1].children[2].children[1].children;
  assert.deepEqual(trends.map(block=>block.children[2].textContent),['50% below','100% above']);
  assert.deepEqual(trends.map(block=>block.children[3].textContent),['Prior 1 avg 120','Prior 1 avg 30']);
  assert.deepEqual(stages[1].children.map(member => member.children[0].children[0].portrait),
    ['data:image/png;base64,Sonia', 'data:image/png;base64,Ari']);
  for (const member of stages[1].children) {
    const avatar = member.children[0].children[0];
    assert.deepEqual([avatar.align,avatar.bag], ['bottom',false]);
  }

  await env.openHuntArchive($('archiveCaves').children[1].href.split('/')[1]);
  assert.equal($('archiveCaveTitle').textContent, 'Dragon 6');
  const listDps = () => $('archiveCaveHunts').children.map(card => card.children[2].children[1].children[0].children[1].textContent);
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

test('a saved matched expectation and simulator forecast compare against their own observed totals', async () => {
  const {env,$,capture}=view();
  const hunt=capture('b',120000,3600,1e6,'Dragon 6',60000);
  env.visitHuntSummaries=async visit=>visit(env.summarizeHunt(hunt),hunt.segments);
  env.tierRecord=async()=>({report:{schema:12,completed:true,ended:120000,total:3600,damageMs:60000,duration:60000,
    expected:50,partyHunts:3,simCheck:{version:1,groups:[{actor:'Ari',ms:60000,actual:9,expected:10,basis:'Saved forecast'}]}}});
  env.reviewSimHunt=()=>{throw Error('Current forecast should be reused')};
  await env.openHuntArchive();await new Promise(resolve=>setImmediate(resolve));
  const [party,theory]=$('archiveRecentHunts').children[0].children[3].children;
  assert.equal(party.children[1].textContent,'20% above');
  assert.match(party.children.at(-1).textContent,/3 prior hunts/);
  assert.equal(theory.children[1].textContent,'10% below');
  assert.match(theory.children.at(-1).textContent,/Ari.*saved forecast/);
});
