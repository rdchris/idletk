const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = name => readFileSync(path.join(__dirname, '..', 'IdleTK-Browser-Meter', name), 'utf8');

function artContext(...names) {
  const draws = [];
  const canvases = names.map(png => {
    const ctx = {drawImage: (...args) => draws.push(args)};
    return {getContext: () => ctx, toDataURL: () => png};
  });
  const pending = [...canvases];
  const env = vm.createContext({document: {createElement: () => pending.shift()},
    $: () => ({setAttribute() {}}), localStorage: {getItem: () => null}});
  vm.runInContext(read('portraits.js'), env);
  return {env, canvases, draws};
}

function sprite(name, x, y, w, h, action = 'WALK_DOWN_0') {
  const frame = {x, y, realWidth: 65, realHeight: 65, cutX: 3, cutY: 5,
    cutWidth: w, cutHeight: h, source: {image: name}};
  return {texture: {frames: {[name + '_' + action]: frame}}};
}

function equippedParty() {
  const {env} = artContext('Sonia face', 'Sonia model', 'Ally face', 'Ally model');
  Object.assign(env, {setInterval() {}, window: {addEventListener() {}}});
  vm.runInContext(read('hunt-capture.js'), env);
  const doll = name => ({
    _appearance: {head: {framePrefix: name}, body: {framePrefix: 'body'}},
    _head: sprite(name, 5, 4, 33, 18), _body: sprite('body', 13, 10, 38, 55)
  });
  const player = {name: 'Sonia', equipment: [{identifier: 'staff'}], paperDoll: doll('Sonia')};
  const ally = {name: 'Ally', _alive: true, _isRecruit: true, paperDoll: doll('Ally')};
  const scene = {player, _troopAllies: [ally], inventorySystem: {getByIdentifier: identifier => ({identifier})}};
  return {env, scene};
}

test('December 30 equipped roster uses the passive lookup, leaving the trap table alone', () => {
  const {env, scene} = equippedParty();
  vm.runInContext(read('client-builds.js'), env);
  const profile = env.clientProfile('sha256:0fd8db4680ffced2b25502daf1ab8a1033526d0e60f6105cf93382bba9773b12');
  const weaponInfo = vm.runInNewContext(profile.code(vm.runInContext('weaponReader', env), 'room-ready'), {
    Sp: () => ({gearIds: {weapon: 'axe'}}), jr: () => null, $1: [null, 'dart'],
    z1: def => ({key: def.identifier}), U9: () => null, ft: id => id, V8() {}, E5() {}
  });
  const {roster} = env.readHuntState.call(scene, weaponInfo);
  assert.deepEqual(Array.from(roster, r => r.weaponCheck.key), ['staff', 'axe']);
  const art = env.readRosterArt.call(scene, weaponInfo);
  assert.deepEqual(Array.from(art, r => [r.face, r.portrait, r.portraitItem]), [
    ['Sonia face', 'Sonia model', 'staff'], ['Ally face', 'Ally model', 'axe']
  ]);
});

test('a failed weapon lookup keeps both portraits and the other member’s equipment', () => {
  const {env, scene} = equippedParty();
  const weaponInfo = (_, actor) => {
    if (actor === scene.player) throw Error('Inventory unavailable');
    return {item: 'axe'};
  };
  const {roster} = env.readHuntState.call(scene, weaponInfo);
  assert.equal(roster[0].weaponCheck, undefined);
  assert.equal(roster[0].item, 'staff');
  assert.equal(roster[1].item, 'axe');
  const art = env.readRosterArt.call(scene, weaponInfo);
  assert.deepEqual(Array.from(art, r => [r.face, r.portraitItem]), [['Sonia face', ''], ['Ally face', 'axe']]);
});

test('standing art retains equipment and chart art reads the entire head frame', () => {
  const {env, canvases: [face, standing], draws} = artContext('face', 'portrait');
  const doll = {_weaponFamily: 'sword', _appearance: {
    body: {framePrefix: 'body'}, head: {framePrefix: 'head'}, weapon: {framePrefix: 'weapon'}},
    _body: sprite('body', 13, 10, 38, 55, 'WALK_DOWN_WEAPON_0'),
    _head: sprite('head', 5, 4, 33, 18, 'WALK_DOWN_WEAPON_0'),
    _weapon: sprite('weapon', 14, 2, 51, 16)};
  const [person] = env.readRosterArt.call({player: {name: 'Sonia', paperDoll: doll}});
  assert.equal(person.portrait, 'portrait');
  assert.equal(person.face, 'face');
  assert.deepEqual([standing.width, standing.height], [60, 63]);
  assert.deepEqual([face.width, face.height], [40, 40]);
  assert.equal(standing.getContext().imageSmoothingEnabled, false);
  assert.equal(face.getContext().imageSmoothingEnabled, false);
  assert.deepEqual(draws, [
    ['head', 3, 5, 33, 18, 3, 11, 33, 18],
    ['body', 3, 5, 38, 55, 8, 8, 38, 55],
    ['head', 3, 5, 33, 18, 0, 2, 33, 18],
    ['weapon', 3, 5, 51, 16, 9, 0, 51, 16]
  ]);
});

test('refresh keeps a recruit’s face when the equipped standing frames are unavailable', async () => {
  const {env, canvases: [face], draws} = artContext('recruit face');
  const recruit = {name: 'Recruit', _isRecruit: true, _alive: true, paperDoll: {
    _weaponFamily: 'bow', _appearance: {body: {framePrefix: 'body'}, head: {framePrefix: 'head'}},
    _head: sprite('head', 20, 11, 12, 23)
  }};
  const scene = {player: {name: 'Sonia'}, _troopAllies: [recruit]};
  const people = new Map([['Recruit', {portrait: 'old standing portrait', face: 'old face'}]]);
  Object.assign(env, {ready: true, generation: 1, huntId: 'hunt', activeCave: 'dragon', LIMIT: {actors: 40},
    live: {people}, performance: {now: () => 0}, withGameScene: reader => reader.call(scene),
    recordProfiles: async () => {}, journalError: error => assert.fail(error)});
  await env.refreshPortraits();
  assert.equal(people.get('Recruit').face, 'recruit face');
  assert.equal(people.get('Recruit').portrait, 'old standing portrait');
  assert.deepEqual([face.width, face.height], [28, 28]);
  assert.deepEqual(draws, [['head', 3, 5, 12, 23, 8, 2, 12, 23]]);
});

test('Bored combines the player’s dyed emote head with the unarmed body', () => {
  const {env, draws} = artContext('face', 'bored', 'standing');
  const body = sprite('body', 13, 10, 38, 55);
  body.texture.frames.body_WALK_DOWN_WEAPON_0 = {...body.texture.frames.body_WALK_DOWN_0, source: {image: 'armed body'}};
  const doll = {_weaponFamily: 'sword', _appearance: {
    body: {framePrefix: 'body'}, head: {framePrefix: 'head'}, weapon: {framePrefix: 'weapon'}},
    _body: body, _head: sprite('head', 19, 4, 21, 18, 'WALK_DOWN_WEAPON_0'),
    _weapon: sprite('weapon', 14, 2, 51, 16)};
  const texture = sprite('emote_51', 20, 6, 23, 17, 'BORED_0').texture;
  texture.customData = {meta: {pivot: {x: 32, y: 32}, cell: {w: 65, h: 65}}};
  const player = {name: 'Main', hairId: 51, hairDye: 4, paperDoll: doll};
  const textures = {exists: key => key === 'emote_51_h4', get: key => {
    assert.equal(key, 'emote_51_h4');
    return texture;
  }};
  const [person] = env.readRosterArt.call({player, textures});
  assert.equal(person.boredPortrait, 'bored');
  assert.equal(person.portrait, 'standing');
  assert.deepEqual(draws.slice(1, 3), [
    ['body', 3, 5, 38, 55, 0, 4, 38, 55],
    ['emote_51', 3, 5, 23, 17, 7, 0, 23, 17]
  ]);
});

test('unsupported capture renders the active player’s Sad pose and releases all debugger handles', async () => {
  const {env,draws}=artContext('data:image/png;base64,sad');
  const texture=sprite('emote_51',20,6,23,17,'SAD_0').texture;
  texture.customData={meta:{pivot:{x:32,y:32},cell:{w:65,h:65}}};
  const scene={sys:{isActive:()=>true},player:{name:'Current',hairId:51,hairDye:4,paperDoll:{
    _appearance:{body:{framePrefix:'body'},head:{}},_body:sprite('body',13,10,38,55)
  }},textures:{exists:key=>key==='emote_51_h4',get:()=>texture}};
  const group='unsupported-portrait-test',calls=[];
  Object.assign(env,{crypto:{randomUUID:()=>'test'},cmd:async(method,params)=>{
    calls.push(method);
    if(method==='Runtime.callFunctionOn')return {result:{value:vm.runInContext('('+params.functionDeclaration+')',env)
      .call([{scene:{keys:{GameScene:scene}}}])}};
    assert.equal(params.objectGroup,group);
    if(method==='Runtime.queryObjects')return {objects:{objectId:'games'}};
    if(method==='Runtime.evaluate')return {result:{objectId:'prototype'}};
  }});
  const art=await env.unsupportedPlayerPortrait();
  assert.equal(art.name,'Current');assert.equal(art.emote,'SAD');
  assert.deepEqual(draws.map(draw=>draw[0]),['body','emote_51']);
  assert.equal(calls.at(-1),'Runtime.releaseObjectGroup');
});

test('Celebrate uses the game’s body and head pose without replacing standing equipment art', () => {
  const {env, draws} = artContext('face', 'celebrating', 'standing');
  const body = sprite('body', 13, 10, 38, 55, 'WALK_DOWN_WEAPON_0');
  const head = sprite('head', 5, 4, 33, 18, 'WALK_DOWN_WEAPON_0');
  body.texture.frames.body_CELEBRATE = {...body.texture.frames.body_WALK_DOWN_WEAPON_0, source:{image:'celebrating body'}};
  head.texture.frames.head_CELEBRATE = {...head.texture.frames.head_WALK_DOWN_WEAPON_0, source:{image:'celebrating head'}};
  const drawOrders = [];
  drawOrders[93] = 'hb';
  const doll = {_weaponFamily:'sword', _drawOrders:drawOrders, _appearance:{
    body:{framePrefix:'body'}, head:{framePrefix:'head'}, weapon:{framePrefix:'weapon'}
  }, _body:body, _head:head, _weapon:sprite('weapon',14,2,51,16)};
  const [person] = env.readRosterArt.call({player:{name:'Main', paperDoll:doll}});
  assert.equal(person.celebratePortrait, 'celebrating');
  assert.equal(person.portrait, 'standing');
  assert.deepEqual(draws.map(args => args[0]), ['head', 'celebrating head', 'celebrating body', 'body', 'head', 'weapon']);
});

test('encounter art loads and composites a recruit’s requested south-facing expression', () => {
  const {env,draws} = artContext('recruit wink');
  const recruit = {name: 'Recruit', _isRecruit: true, _alive: true, paperDoll: {
    _appearance: {head: {atlasKey:'hair_24_h4'}, body: {framePrefix:'body'}},
    _body: sprite('body',13,10,38,55)
  }};
  const texture = sprite('emote_24',20,6,23,17,'WINK_0').texture;
  texture.customData = {meta:{pivot:{x:32,y:32},cell:{w:65,h:65}}};
  let loaded = false;
  const textures = {exists: key => loaded && key==='emote_24_h4', get: () => texture};
  const scene = {player:{name:'Sonia'}, _troopAllies:[recruit], textures};
  const [art] = env.readRosterArt.call(scene,null,[['Recruit','WINK']],(owner,actor)=>{
    assert.equal(owner,scene);
    assert.equal(actor,recruit);
    loaded=true;
  });
  assert.deepEqual({...art},{name:'Recruit',emote:'WINK',image:'recruit wink'});
  assert.deepEqual(draws,[
    ['body',3,5,38,55,0,4,38,55],
    ['emote_24',3,5,23,17,7,0,23,17]
  ]);
});

test('party art tracks roster swaps outside a cave without updating hunt actors', async () => {
  const {env} = artContext();
  const people = new Map([['Earlier hunt', {}]]);
  const saved = [];
  let sceneArt = [
    {name: 'Main', portrait: 'main sprite', boredPortrait: 'bored sprite'},
    {name: 'First recruit', portrait: 'first sprite'}
  ];
  Object.assign(env, {ready: true, generation: 1, huntId: 'idle', activeCave: '', updated: false,
    live: {people}, performance: {now: () => 0}, withGameScene: () => sceneArt,
    recordProfiles: async people => saved.push(...people), journalError: error => assert.fail(error)});
  async function observe(...names) {
    env.observePartyArt(names.map(name => ({name})));
    await Promise.resolve();
    return Array.from(env.displayedParty(), ({name, portrait, boredPortrait}) => [name, portrait, boredPortrait]);
  }
  assert.deepEqual(await observe('Main', 'First recruit'), [
    ['Main', 'main sprite', 'bored sprite'], ['First recruit', 'first sprite', undefined]
  ]);
  sceneArt = [sceneArt[0], {name: 'New recruit', portrait: 'new sprite'}];
  assert.deepEqual(await observe('Main', 'New recruit'), [
    ['Main', 'main sprite', 'bored sprite'], ['New recruit', 'new sprite', undefined]
  ]);
  assert.deepEqual([...people.keys()], ['Earlier hunt']);
  assert.equal(saved[0].boredPortrait, undefined);
  env.generation++;
  assert.equal(env.displayedParty().length, 0);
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
