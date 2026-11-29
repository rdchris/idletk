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
  assert.equal(frame.image, image);
  assert.deepEqual(drawn, [['ground', 1, 2, 24, 24, 0, 0, 16, 16], ['monster', 8, 9, 31, 32, 65, 16, 62, 64]]);
});

test('cave art rejects a sample from a stale room observation and caches once per cave', async () => {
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
    withGameScene: async () => { reads++; return {map: sampleRoom, image} }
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
  assert.equal((await context.loadCaveArt(['Dragon 6', 'Unknown cave'])).get('Dragon 6'), image);
});
