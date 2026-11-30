const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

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
