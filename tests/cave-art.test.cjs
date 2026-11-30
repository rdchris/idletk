const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../IdleTK-Browser-Meter/cave-art.js'), 'utf8');
const image = 'data:image/png;base64,iVBORw0KGgo=';

test('cave art uses loaded ground tiles and a cave monster frame', () => {
  const drawn = [];
  const canvas = {
    getContext: () => ({fillRect() {}, drawImage(...args) { drawn.push(args) }}),
    toDataURL: () => image
  };
  const context = vm.createContext({document: {createElement: () => canvas}});
  vm.runInContext(source, context);
  const monsterFrame = {source: {image: 'monster'}, cutX: 8, cutY: 9, cutWidth: 31, cutHeight: 32};
  const frame = context.readCaveArtFrame.call({
    _mapId: 'TK060255', _mapData: {width: 22, height: 22}, player: {gridCol: 10, gridRow: 9},
    _groundTileArt: (x, y) => x === 4 && y === 6 ? {img: 'ground', x: 1, y: 2, size: 24} : null,
    monsters: [{alive: true, sprite: {visible: true, frame: monsterFrame}}]
  });
  assert.equal(frame.map, 'TK060255');
  assert.equal(frame.ground, image);
  assert.equal(frame.monster, image);
  assert.deepEqual(drawn, [['ground', 1, 2, 24, 24, 0, 0, 16, 16], ['monster', 8, 9, 31, 32, 0, 0, 31, 32]]);
  assert.deepEqual([canvas.width,canvas.height],[31,32]);
});

test('cave art rejects stale rooms and keeps a bounded collection of distinct rooms per dungeon', async () => {
  let now = 100, sampleRoom = 'TK060250', reads = 0;
  const store = {};
  const context = vm.createContext({
    chrome: {storage: {local: {
      async get(keys) {
        return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(key => key in store)
          .map(key => [key, store[key]]));
      },
      async set(values) { Object.assign(store, values) }
    }}},
    performance: {now: () => now}, ready: true, generation: 1, roomEpoch: 1, context: 'TK060255|',
    caveLabel: (room, title) => title,
    withGameScene: async () => { reads++; return {map: sampleRoom, ground:image, monster:image} }
  });
  vm.runInContext(source, context);
  const cave = {cave: 'dragon', title: 'Dragon 6'};
  await context.captureCaveArt('TK060255|', cave);
  assert.equal((await context.loadCaveArt(['Dragon 6'])).size, 0);
  sampleRoom = 'TK060255';
  await context.captureCaveArt('TK060255|', cave);
  assert.equal(reads, 1);
  now += 15000;
  await context.captureCaveArt('TK060255|', cave);
  await context.captureCaveArt('TK060255|', cave);
  assert.equal(reads, 2);
  for(let i=0;i<5;i++){
    sampleRoom='Room'+i;context.context=sampleRoom+'|';
    await context.captureCaveArt(context.context,cave);
  }
  const art=(await context.loadCaveArt(['Dragon 6', 'Unknown cave'])).get('Dragon 6');
  assert.equal(art.monster,image);
  assert.equal(art.rooms.length,4);
  assert.equal(reads,5);
  const roomFor=id=>context.archiveRoomScene(art,id).room.map;
  assert.equal(roomFor('hunt1'),roomFor('hunt1'));
  assert.ok(new Set(['a','b','c','d'].map(roomFor)).size>1);
});
