const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');

test('reads the active class priorities, legacy single mode and nearest fallback without mutating game settings',()=>{
  const prefs=new Map(),env=vm.createContext({setInterval(){},localStorage:{getItem:key=>prefs.get(key)??null}});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/hunt-capture.js','utf8'),env);
  const read=()=>env.readHuntState.call({player:{baseClass:'Poet'},_mapId:'room'}).targetRules;
  prefs.set('tk_target_priority_rules::mage','["lowest"]');
  assert.deepEqual([...read()],[]);
  prefs.set('tk_target_priority','marked');
  assert.deepEqual([...read()],['marked']);
  prefs.set('tk_target_priority::poet','boss');
  assert.deepEqual([...read()],['boss']);
  prefs.set('tk_target_priority_rules::poet','["highest","boss"]');
  assert.deepEqual([...read()],['highest','boss']);
  prefs.set('tk_target_priority_rules::poet','[]');
  assert.deepEqual([...read()],[]);
  prefs.set('tk_target_priority_rules::poet','broken');
  assert.equal(read(),undefined);
});
