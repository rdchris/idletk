const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const game = vm.createContext({$: () => ({addEventListener() {}})});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/crafter-timers.js'), 'utf8'), game);
const now = 10000;
const orderTime = (p, order) => (order.count-order.prepared-order.collected)*2000;
const paceFor = () => ({perBeat:4, beatMs:1000, attemptIntervalMs:250});
function read(scene) {
  return game.readCrafterJobs(scene, orderTime, paceFor, now).jobs;
}

test('independent orders use the main character and the client ETA, including partially collected sweeps', () => {
  const orders = {};
  for (const key of ['gemcutting','jewelry','smelting','foodprep','chef','metalworking']) {
    orders[key] = {profKey:key,recipeId:'cut_amber',count:20,prepared:5,collected:4};
  }
  orders.jewelry.legs = [{recipeId:'first',count:10},{recipeId:'second',count:10}];
  orders.smelting.prepared = 16;
  const player = {craftOrders:orders};
  const scene = {player,_craftOrderWorking:'chef',_troopAllies:[{diggerHire:{leftMs:20}}],
    _craftBatchLabel:()=>'Cut amber'};
  const before = JSON.stringify(scene);
  const jobs = read(scene);
  assert.equal(jobs.length, 6);
  assert.deepEqual(Array.from(jobs,j=>j.sprite), ['sel','sel','gruff','min','min','beard-smith']);
  assert.equal(jobs[0].remaining, 22000);
  assert.equal(jobs[0].task, 'Cut amber');
  assert.equal(jobs[0].detail, '11 to prepare · 5 to collect');
  assert.equal(jobs[1].task, 'Jewelry sweep');
  assert.equal(jobs[2].status, 'Ready to collect');
  assert.equal(jobs[4].status, 'Working at bench');
  assert.equal(jobs[4].remaining, null);
  assert.equal(JSON.stringify(scene), before);
  assert.equal(read({_troopAllies:scene._troopAllies, player:{}}).length, 0);
});

test('digger countdown freezes during personal digs and stays collectable until claimed', () => {
  const player = {diggerHire:{depth:'earth',leftMs:15000,tickAt:9500}};
  assert.equal(read({player})[0].remaining, 14500);
  player.digSession = {};
  assert.equal(read({player})[0].status, 'Paused');
  assert.equal(read({player})[0].remaining, 15000);
  player.diggerHire.leftMs = 0;
  assert.equal(read({player})[0].status, 'Ready to collect');
  player.diggerHire = null;
  assert.equal(read({player}).length, 0);
});

test('bench batches include queued recipes and use the correct pace for each kind of work', () => {
  const player = {craftBatch:{apprentice:true,profKey:'gemcutting',recipeId:'amber',remaining:3,
    sweep:[{recipeId:'white_amber',remaining:5}],tickAt:now-100}};
  assert.equal(read({player})[0].remaining, 1900);
  player.craftBatch.apprentice = false;
  assert.equal(read({player})[0].remaining, 3000);
  const missing = game.readCrafterJobs({player},null,null,now);
  assert.equal(missing.jobs[0].remaining, null);
});

test('anvil work reports progress until the game supplies a report', () => {
  const player = {anvilBatch:{prep:true,total:4,done:1,i:0,queue:[{where:'vault'}],stopName:'Fine +20%'}};
  assert.equal(read({player})[0].detail, '1 of 4 weapons at grade');
  assert.equal(read({player})[0].remaining, null);
  assert.equal(read({player,_smithVaultReach:()=>false})[0].status, 'Waiting for vault');
  delete player.anvilBatch;
  player.anvilReport = {prep:true};
  player.apprenticeReport = {label:'Cut amber'};
  assert.deepEqual(Array.from(read({player}),j=>j.status), ['Report ready','Report ready']);
});

test('binding resolves the client dialog helpers and has a safe fallback for older bundles', () => {
  const source = '_greetFromOrders(e,t){let{label:o}=eh(a),i=Number(a.prepared)||0,r=ix(a),l=y$(Wye(t,a));}' +
    'let f=_e.craftPacing(l.player,T0t,c);this._perBeat=f.perBeat';
  const ctx = {tracker:{},Wye:()=>42000,T0t:1100,_e:{craftPacing:paceFor}};
  const scene = {player:{craftOrders:{jewelry:{profKey:'jewelry',recipeId:'charm',count:3}}}};
  vm.runInNewContext(game.crafterReaderBinding(source),ctx);
  assert.equal(ctx.tracker.readCrafters(scene).jobs[0].remaining,42000);
  vm.runInNewContext(game.crafterReaderBinding(''),ctx);
  assert.equal(ctx.tracker.readCrafters(scene).jobs[0].remaining,null);
});

test('the hired farmhand shares the crafter list through a full bag, completion, and dismissal', () => {
  const hand = {hours:2,leftMs:3600000,tally:{cuts:12,watered:1},full:true};
  const scene = {player:{farmHand:hand,diggerHire:{depth:'earth',leftMs:90000}}};
  const jobs = read(scene);
  assert.equal(jobs.length,2);
  const working = game.orderCrafterJobs(jobs,1000).find(job=>job.sprite==='ssal');
  assert.equal(working.worker,'Ssal’s farmhand');
  assert.equal(working.detail,'12 crops cut · 1 cell watered · Bag full');
  assert.equal(working.remaining,3599000);
  assert.equal(hand.leftMs,3600000);
  assert.equal(game.crafterProgress(working),1-3599000/7200000);
  hand.leftMs=0;
  const done = game.orderCrafterJobs(read(scene),2000).find(job=>job.sprite==='ssal');
  assert.equal(game.crafterJobTimer(done),'Report ready');
  assert.equal(game.crafterProgress(done),1);
  scene.player.farmHand=null;
  assert.equal(read(scene).length,1);
});
