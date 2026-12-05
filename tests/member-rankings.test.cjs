const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {compactArchive}=require('./support/compact-archive.cjs');

test('rank each Sentry lineup on one shared clock and distinguish missing support from zero',()=>{
  const env=vm.createContext({roomLabel:room=>room,readableItem:item=>item});
  for(const file of ['database','member-rankings'])
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),env);
  const groups=new Map(),base={source:'Capture',sentryRoom:true,room:'Dragon',size:4,lineup:'A / B / C',duration:1000};
  const add=fields=>env.addMemberSituation(groups,{...base,...fields},'segment');
  add({actor:'A',damage:50,supportDamage:20});add({actor:'B',damage:50,supportDamage:0});
  add({actor:'Sonia',damage:75});add({actor:'Troops',role:'Ally',damage:100});
  add({room:'Other',sentryRoom:false,actor:'A',damage:1000});
  add({lineup:'D',actor:'D',damage:10});
  assert.equal(groups.size,2);
  const first=[...groups.values()][0];
  assert.equal(first.segments.size,1);
  const rows=env.rankedMemberRows(first,1000);
  assert.deepEqual(Array.from(rows,r=>[r.name,...Array.from({length:3},(_,i)=>r.ranks[i]??null)]),
    [['Sonia',1,null,null],['A',2,2,1],['B',2,1,2],['C',null,null,null]]);
});

test('top characters average each of their latest ten Sentry rates from the matching hunts',async()=>{
  const ctx=vm.createContext({});
  for(const file of ['database','hunt-simulator','hunt-summary','cave-catalog','cave-labels','previous-hunt','best-hunt-context','member-rankings']){
    vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+file+'.js','utf8'),ctx);
  }
  const sonia={actor:'Sonia',role:'Player'},staff={actor:'Staff',role:'mage'},leaf={actor:'Leaf',role:'mage'};
  function capture(n,members,{dps=100,cave='Dragon 6',duration=1200000,sentryRoom=true,complete=true,part=0}={}){
    return [sonia,...members].map((member,index)=>({...member,hunt:'hunt'+n,source:'Capture',segment:n+'|'+part,date:n*1e6+duration+part,
      lineup:members.map(m=>m.actor).join(' / '),cave,duration,sentryRoom,archiveSentryOnly:true,
      damage:dps*duration/1000/(members.length+1),huntComplete:complete&&index===0}));
  }
  const groups=[capture(1,[staff],{dps:10000})];
  for(let n=2;n<=11;n++){
    const cave=n%2?'Hill Ogres 6':'Dragon 6';
    groups.push(capture(n,[staff],{cave,dps:20*n}));
  }
  groups.push(capture(11,[staff],{cave:'Hill Ogres 6',dps:1000,duration:2400000,part:1,sentryRoom:false}));
  groups.push(capture(11,[staff],{cave:'hamecho_6',dps:40,duration:2400000,part:2}));
  groups.push(capture(12,[staff],{cave:'Hill Ogres 5',dps:50000}));
  groups.push(capture(13,[staff],{cave:'Hill Ogres 6',dps:50000,complete:false}));
  groups.push(capture(14,[staff],{cave:'Tiger Palace',dps:50000}));
  groups.push(capture(15,[staff],{cave:'Hill Ogres 6',dps:50000,sentryRoom:false}));
  groups.push(capture(16,[leaf],{dps:600}));
  for(let i=0;i<10;i++)groups.push(capture(17+i,[{actor:'Low'+i,weapon:'sword',role:'warrior'}],{dps:2*i}));
  ctx.visitCompactEvidenceHunts=compactArchive(()=>groups.flat());
  const dragon=Array.from(await ctx.recentCharacterRanks([1,2,4,6,8,10,16].map(n=>'hunt'+n)));
  assert.equal(dragon[0].actor,'Staff');
  assert.equal(dragon[0].hunts,6);
  assert.equal(dragon[0].dps,5300/6);
  const hill=Array.from(await ctx.recentCharacterRanks([3,5,7,9,11].map(n=>'hunt'+n)));
  assert.equal(hill.length,2);
  assert.equal(hill[0].hunts,5);
  assert.equal(hill[0].dps,58);
  assert.equal((await ctx.recentCharacterRanks([])).length,0);
  const top=Array.from(await ctx.recentCharacterRanks());
  assert.equal(top.length,10);
  assert.equal(top[0].actor,'Staff');
  assert.equal(top[0].hunts,10);
  assert.equal(top[0].dps,2557);
  assert.equal(top[1].actor,'Leaf');
  assert.ok(top.every((row,i)=>i===0||top[i-1].dps>=row.dps));
});
