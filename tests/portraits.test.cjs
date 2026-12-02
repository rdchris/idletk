const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', name), 'utf8');

test('front-facing atlas layers retain their native pixels and full equipment bounds', () => {
  const draws = [];
  const ctx = {drawImage: (...args) => draws.push(args)};
  const canvases=[];
  const env = vm.createContext({document: {createElement: () => {
    const label=canvases.length?'face':'portrait';
    const canvas={getContext:()=>ctx,toDataURL:()=>label};canvases.push(canvas);return canvas;
  }},
    $: () => ({setAttribute() {}}), localStorage: {getItem: () => null}});
  vm.runInContext(read('portraits.js'), env);
  function sprite(name, x, y, w, h) {
    const frame = {x, y, realWidth: 65, realHeight: 65, cutX: 3, cutY: 5,
      cutWidth: w, cutHeight: h, source: {image: name}};
    return {texture: {frames: {[name + '_WALK_DOWN_0']: frame}}};
  }
  const doll = {_appearance: {body: {framePrefix: 'body'}, head: {framePrefix: 'head'}},
    _body: sprite('body', 0, 10, 38, 55), _head: sprite('head', -3, 4, 21, 18)};
  const [person] = env.readRosterArt.call({player: {name: 'Sonia', paperDoll: doll}});
  assert.equal(person.portrait, 'portrait');
  assert.equal(person.face,'face');
  assert.deepEqual(canvases.map(c=>[c.width,c.height]),[[41,61],[21,18]]);
  assert.equal(ctx.imageSmoothingEnabled, false);
  assert.deepEqual(draws, [
    ['body', 3, 5, 38, 55, 3, 6, 38, 55],
    ['head', 3, 5, 21, 18, 0, 0, 21, 18],
    [canvases[0],0,0,21,18,0,0,21,18]
  ]);
});

test('archive lineup doubles a 61px model and reserves only its visible width', () => {
  const show = vm.runInNewContext(read('portrait-view.js') + ';showPortrait');
  const img = {naturalWidth: 41, naturalHeight: 61, complete: true, dataset: {},
    classList: {add() {}}, getAttribute() {return this.src}, style: {}};
  show(img, 'standing.png', 'bottom');
  assert.deepEqual([img.width, img.height], [82, 122]);
  assert.equal(img.style.padding, '6px 0px 0px 0px');
  show(img, 'standing.png');
  assert.deepEqual([img.width, img.height], [82, 122]);
  assert.equal(img.style.padding, '3px 23px 3px 23px');
});

test('character portraits use the largest whole multiple that fits the shared 128px frame', () => {
  const show = vm.runInNewContext(read('portrait-view.js') + ';showPortrait');
  const frame = 128;
  for (const [w, h, scale] of [
    [41, 61, 2], [64, 64, 2], [16, 16, 8], [150, 60, 1]
  ]) {
    const img = {naturalWidth: w, naturalHeight: h, complete: false, dataset: {},
      classList: {add() {}}, getAttribute() {return this.src}, style: {}};
    show(img, 'sprite.png');
    assert.equal(img.width, frame);
    img.onload();
    assert.deepEqual([img.width, img.height], [w * scale, h * scale]);
    const [top, right, bottom, left] = img.style.padding.split(' ').map(parseFloat);
    assert.ok([top, right, bottom, left].every(Number.isInteger));
    assert.equal(left + img.width + right, Math.max(frame, img.width));
    assert.equal(top + img.height + bottom, Math.max(frame, img.height));
  }
});

test('responsive styles leave portrait dimensions under the pixel renderer’s control', () => {
  for (const file of ['style.css', 'ledger.css', 'hunt-archive.css', 'hunt-simulator.css']) {
    for (const rule of read(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/(?:\.portrait\b|\.pixelPortrait\b|\.selectedHero\s+img|\.duel\s+img)/.test(rule[1])) {
        assert.doesNotMatch(rule[2], /(?:^|;)\s*(?:width|height|inline-size|block-size)\s*:/, rule[1]);
      }
    }
  }
});
