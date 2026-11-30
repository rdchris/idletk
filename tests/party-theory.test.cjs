const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {compactArchive}=require('./support/compact-archive.cjs');
const ctx=vm.createContext({});
for(const script of ['database','cave-catalog','hunt-summary','performance','hunt-insights','weapon-data','role-ratings',
  'tier-model','hunt-simulator','wayfare','party-roster','party-plans','party-theory']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+script+'.js','utf8'),ctx);
}
const sonia={actor:'Sonia',weapon:'dark_staff',role:'Player'};
const leaf={actor:'Leaf',weapon:'sa_san_spectral_leaf_ppp',role:'mage'};
const sword={actor:'Sword',weapon:'sword',role:'warrior'};
const staff={actor:'Staff',weapon:'zibong_staff',role:'mage'};
const axe={actor:'Axe',weapon:'stone_axe',role:'warrior'};
const spear={actor:'Spear',weapon:'destiny_spear',role:'mage'};
const secondStaff={actor:'Other staff',weapon:'sa_san_zibong_staff_ppp',role:'mage'};

function capture(n,members,{xp=100,dps=100,cave='Dragon 6',duration=60000,sentryRoom=true,complete=true,part=0}={}){
  const end=n*1e6+duration+part;
  const segment='segment'+n+'-'+part;
  return [sonia,...members].map((member,index)=>({...member,id:segment+'|'+member.actor,hunt:'hunt'+n,segment,
    source:'Capture',started:n*1e6,date:end,room:'Sentry',lineup:members.map(m=>m.actor).sort().join(' / '),
    cave,size:members.length+1,duration,sentryRoom,archiveSentryOnly:true,xp,charmXp:0,damage:dps*duration/1000/(members.length+1),
    mana:{ms:duration,capMin:1e7,capMax:1e7},lfg:6,bagReading:index===0?'[]':undefined,huntComplete:complete&&index===0}));
}

async function study(groups,objective){
  const rows=groups.flat().sort((a,b)=>a.hunt.localeCompare(b.hunt));
  ctx.visitCompactEvidenceHunts=compactArchive(()=>rows);
  return ctx.loadPartyRecommendations(Infinity,undefined,undefined,{objective});
}
const names=forecast=>Array.from(forecast.result.members,row=>row.actor).sort();
const predict=(data,excluded=[])=>ctx.predictParty(data.theoryHunts,data.formats.get(4),data.recentParty,excluded);

test('forecasts optimize separate goals, learn a Leaf interaction and honor weapon and availability constraints',async()=>{
  const cases=[
    {members:[leaf,staff,axe],xp:500,dps:110},
    {members:[leaf,staff,spear],xp:535,dps:120},
    {members:[sword,staff,axe],xp:180,dps:190},
    {members:[sword,staff,spear],xp:180,dps:210},
    {members:[leaf,secondStaff,axe],xp:160,dps:110},
    {members:[sword,secondStaff,axe],xp:160,dps:210}
  ];
  const groups=Array.from({length:60},(_,i)=>{
    const row=cases[i%cases.length];
    return capture(i+1,row.members,row);
  });
  const xp=predict(await study(groups,'xp')),dps=predict(await study(groups,'dps'));
  assert.ok(names(xp).includes('Leaf'));
  assert.ok(names(xp).includes('Staff'));
  assert.ok(names(dps).includes('Sword'));
  assert.ok(!names(dps).includes('Leaf'));
  const sameFamily=names(xp).filter(name=>name.toLowerCase().includes('staff'));
  assert.equal(sameFamily.length,1);
  const withoutLeaf=predict(await study(groups,'xp'),['Leaf']);
  assert.ok(!names(withoutLeaf).includes('Leaf'));
  assert.ok(xp.validation.error<xp.validation.baselineError);
  assert.ok(xp.validation.agreement>.7);
  const set=await study(groups,'xp');
  const model=ctx.fitPartyForecast(ctx.partyForecastExamples(set.theoryHunts,4,'xp'));
  assert.ok(model.coefficients.get('pair:spectral_leaf/zibong_staff')>0);
});

test('validation keeps whole hunts out of training, including any earlier overlapping hunt',()=>{
  const groups=Array.from({length:10},(_,index)=>{
    const sample={setup:{leader:sonia},members:[leaf,staff,axe],value:100,weight:1,features:new Map()};
    const start=index*100;
    return {id:String(index),start,end:start+50,examples:[sample]};
  });
  groups[7].start=710;
  groups[7].end=815;
  groups[8].end=830;
  groups[8].examples[0].value=500;
  groups[9].examples[0].value=500;
  const validation=ctx.validatePartyForecast(groups);
  assert.equal(validation.train,7);
  assert.equal(validation.test,2);
  assert.ok(Math.abs(validation.error-400)<1e-8);
  assert.equal(validation.baselineError,400);
  assert.equal(ctx.validatePartyForecast(groups.slice(0,3)),null);
});

test('top characters average each of their latest ten Sentry hunt rates across both caves',async()=>{
  const groups=[capture(1,[staff],{dps:10000})];
  for(let n=2;n<=11;n++){
    const cave=n%2?'Hill Ogres 6':'Dragon 6';
    groups.push(capture(n,[staff],{cave,dps:20*n}));
  }
  groups.push(capture(11,[staff],{cave:'Hill Ogres 6',dps:1000,duration:120000,part:1,sentryRoom:false}));
  groups.push(capture(11,[staff],{cave:'hamecho_6',dps:40,duration:120000,part:2}));
  groups.push(capture(12,[staff],{cave:'Hill Ogres 5',dps:50000}));
  groups.push(capture(13,[staff],{cave:'Hill Ogres 6',dps:50000,complete:false}));
  groups.push(capture(14,[staff],{cave:'Tiger Palace',dps:50000}));
  groups.push(capture(15,[staff],{cave:'Hill Ogres 6',dps:50000,sentryRoom:false}));
  groups.push(capture(16,[leaf],{dps:600}));
  for(let i=0;i<10;i++)groups.push(capture(17+i,[{actor:'Low'+i,weapon:'sword',role:'warrior'}],{dps:2*i}));
  const data=await study(groups,'dps');
  const top=Array.from(data.topCharacters);
  assert.equal(top.length,10);
  assert.equal(top[0].actor,'Leaf');
  assert.equal(top[0].hunts,1);
  assert.equal(top[1].actor,'Staff');
  assert.equal(top[1].hunts,10);
  assert.equal(top[1].dps,59);
  assert.ok(top.every((row,i)=>i===0||top[i-1].dps>=row.dps));
});

test('nine- and ten-person forecasts find the global best legal lineup for the fitted effects',()=>{
  const others=['flameblade','winter_scepter','bluestones_cutlass','sea_witchs_blade','nimble_blade','big_axe']
    .map((weapon,index)=>({actor:'Recruit '+index,weapon,role:'rogue'}));
  const recruits=[leaf,sword,staff,axe,spear,secondStaff,...others];
  // A Leaf + Staff pairing can beat independently stronger weapons.
  const coefficients=new Map(recruits.map((row,index)=>['actor:'+row.actor,index]));
  coefficients.set('pair:spectral_leaf/zibong_staff',30);
  coefficients.set('pair:destiny_spear/zibong_staff',-9);
  const model={coefficients,rate:value=>value,score:features=>
    Array.from(features).reduce((sum,[key,amount])=>sum+(coefficients.get(key)||0)*amount,0)};
  for(const slots of [8,9]){
    const setup={leader:sonia,bag:[]};
    const forecast=ctx.bestPartyForecast(model,setup,recruits,slots);
    let expected=-Infinity;
    for(let mask=0;mask<2**recruits.length;mask++){
      const lineup=recruits.filter((_,index)=>mask&(1<<index));
      if(lineup.length!==slots||new Set(lineup.map(row=>ctx.tierFamily(row.weapon))).size!==slots)continue;
      expected=Math.max(expected,model.score(ctx.partyForecastFeatures(setup,lineup)));
    }
    assert.equal(forecast.members.length,slots);
    assert.equal(forecast.score,expected);
    assert.ok(forecast.members.some(row=>row.actor==='Leaf'));
  }
});
