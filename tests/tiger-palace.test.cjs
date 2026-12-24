const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');

test('floor retries, verified boss damage, roster credit and pace remain separate',()=>{
  const ctx=vm.createContext({generation:1});
  const run=s=>vm.runInContext(s,ctx);
  run(fs.readFileSync('IdleTK-Browser-Meter/tiger-palace.js','utf8'));
  const read=ctx.makePalaceReader();
  const boss={type:{isBoss:true,label:'Guardian'},alive:true,currentHp:900};
  const add={type:{},alive:true,currentHp:100};
  const tower={floor:179,phase:'boss',mobs:[boss,add],deadlineWall:12000};
  const scene={_towerSys:tower};
  const snapshot=JSON.parse(read(scene,null,true));
  assert.equal(snapshot.hp,900);
  ctx.observePalaceRoom({cave:'tiger_palace',palace:JSON.stringify({...snapshot,at:2000})},[{name:'A'},{name:'B'}]);
  function hit(target,verified){
    ctx.recordPalaceHit({...JSON.parse(read(scene,target,false)),at:3000},
      [{actor:'A',amount:15,effectiveAmount:10},{actor:'B',amount:5,effectiveAmount:0}],verified);
  }
  hit(boss,true);hit(add,true);hit(boss,false);
  assert.equal(run("palaceLatest.members.get('A').damage"),45);
  assert.equal(run("palaceLatest.members.get('A').boss"),10);
  assert.equal(run("palaceLatest.members.get('B').boss"),0);
  assert.equal(run('palaceLatest.unknown'),20);
  assert.equal(run('palaceLatest.lastRequired'),90);
  assert.equal(run('palaceLatest.bossEnd-palaceLatest.bossStart'),1000);
  scene._towerSys={...tower};
  ctx.observePalaceRoom({cave:'tiger_palace',palace:read(scene,null,true)},[]);
  assert.equal(run('palaceAttempts.size'),2);
  assert.equal(run('palaceLatest.members.size'),0);
  ctx.observePalaceRoom({cave:'dragon'},[]);
  assert.equal(run('palaceActive'),null);
  assert.equal(run('palaceVisible'),false);
});

test('retiring old palace attempts releases picker entries and keeps the latest floor',()=>{
  const ctx=vm.createContext({generation:1});
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/tiger-palace.js','utf8'),ctx);
  let removed=0;
  for(let id=1;id<=1000;id++){
    ctx.palaceAttempt({id,floor:id,at:id}).option={remove(){removed++}};
  }
  assert.equal(removed,900);
  assert.equal(vm.runInContext('palaceAttempts.size',ctx),100);
  assert.equal(vm.runInContext('palaceActive.number',ctx),1000);
});
