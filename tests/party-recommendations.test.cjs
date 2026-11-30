const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {compactArchive}=require('./support/compact-archive.cjs');
const ctx=vm.createContext({});
for(const script of ['database','hunt-summary','performance','hunt-insights','weapon-data','role-ratings','tier-model','hunt-simulator','wayfare','party-roster','party-plans']){
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/'+script+'.js','utf8'),ctx);
}
function rows(n,{size=4,weapon='sword',actor='Amy',damage=6000,room='Cave',cave='Dragon 6',duration=60000,cap=1e6,tester='Tester',testDamage=10,xp=damage,bag='Bag',teamKit='Kit'}={}){
  const names=['Sonia',actor,'Bob',...Array.from({length:size-4},(_,i)=>'Recruit'+i),tester];
  const equipment=names.map((name,i)=>[name,i===0?'sword':i===1?weapon:'weapon_'+i,i?[teamKit]:[]]);
  const shared={hunt:'hunt'+n,segment:'segment'+n,source:'Capture',size,room,cave,lineup:names.slice(1).sort().join(' / '),duration,
    lfg:6,mana:{ms:duration,capMin:cap,capMax:cap},date:n*1e6,started:n*1e6-duration,
    maxVita:6e6,control:JSON.stringify([[bag],[],equipment]),heldControl:JSON.stringify([6e6,cap,99,[],[bag],[]]),
    xp,charmXp:0};
  return equipment.map(([name,item],i)=>({...shared,actor:name,id:shared.segment+'|'+name,role:i?'mage':'Player',
    huntComplete:i===0,weapon:item,kit:teamKit,damage:i===1?damage:name===tester?testDamage:6000,supportDamage:i===1?damage/2:0}));
}
function study(hunts,objective){
  return ctx.rankPartyHunts(hunts.map(r=>ctx.summarizePartyHunt(r)).filter(Boolean),undefined,objective);
}
test('bag recommendations follow the modeled mana and party size and skip the main-hand family',()=>{
  const picks=(size,weapon)=>Array.from(ctx.partyBagPicks(size,weapon),r=>[r.pick,r.backup]);
  assert.deepEqual(picks(4,''),[['bluestones_cutlass','destiny_spear'],['bluestones_cutlass','white_moon_axe'],['bluestones_cutlass','destiny_spear']]);
  assert.deepEqual(picks(4,'sa_san_bluestones_cutlass_ppp'),[['destiny_spear','zibong_staff'],['white_moon_axe','destiny_spear'],['destiny_spear','winter_scepter']]);
  for(const size of [9,10]){
    assert.deepEqual(picks(size,'dark_staff'),[['bluestones_cutlass','winter_scepter'],['bluestones_cutlass','spectral_leaf']]);
    assert.deepEqual(picks(size,'legendary_season_spectral'),[['bluestones_cutlass','winter_scepter'],['bluestones_cutlass','winter_scepter']]);
  }
});
test('only complete, identified, legal parties qualify and the Poet may share a recruit weapon',()=>{
  assert.ok(ctx.summarizePartyHunt(rows(1)));
  for(const group of [rows(1,{duration:59999}),rows(1).slice(0,-1),rows(1).map(r=>({...r,huntComplete:false})),
    rows(1).map(r=>r.actor==='Bob'?{...r,weapon:'sa_san_sword_pp'}:r),
    rows(1).map(r=>r.actor==='Amy'?{...r,weapon:'Unknown weapon'}:r)]){
    assert.equal(ctx.summarizePartyHunt(group),null);
  }
});
test('a minority palace segment excludes the whole hunt by cave, name or legacy map ID',()=>{
  for(const metadata of [{cave:'Tiger’s Palace'},{room:'tiger_palace|Sentry'},{room:'TK000230|'},
    {room:'TK100000|TK000225'},{roomName:'Earth Palace'},{cave:'tiger_steps'}]){
    const group=rows(1);Object.assign(group.at(-1),metadata);assert.equal(ctx.summarizePartyHunt(group),null);
  }
  assert.equal(ctx.isPalaceRun({cave:'tiger',roomName:'Tiger Clan Hall'}),false);
  assert.equal(ctx.isPalaceRun({roomName:'Kugnae Palace Store Room'}),false);
});
test('independent hunts trigger one evidence-backed weapon change and total damage counts support exactly once',()=>{
  const baseline=[1,2,3].map(n=>rows(n)),newWeapon={weapon:'axe',damage:18000};
  const group=[...baseline,...[4,5].map(n=>rows(n,newWeapon))];
  assert.equal(study(group).decisions.size,0);
  assert.equal(study([...group,rows(6,{...newWeapon,room:'Sea Palace'})]).decisions.size,0);
  const result=study([...group,rows(6,newWeapon),rows(7,newWeapon)]);
  assert.equal(result.decisions.size,1);
  const [decision]=result.decisions.get('hunt6');
  assert.equal(decision.proof.pairs,3);assert.match(decision.changes[0],/Amy.*sword to axe/);
  assert.equal(result.formats.get(4).current.rates[0],(18000+12000+10)/60);
  assert.equal(study([...baseline,...[4,5,6].map(n=>rows(n,{...newWeapon,room:'Other cave'}))]).decisions.size,0);
  assert.equal(study([...baseline,...[4,5,6].map(n=>rows(n,{...newWeapon,damage:6100}))]).decisions.size,0);
});
test('separate raid sizes keep one test slot open and test-slot rotation creates no change alert',()=>{
  for(const size of [9,10]){
    const rotations=['First','Second','Third','Fourth'].map((tester,i)=>rows(i+1,{size,tester}));
    const result=study(rotations),plan=result.formats.get(size).current;
    assert.equal(plan.members.length,size-1);assert.equal(plan.hunts,4);
    assert.ok(plan.members.every(m=>!['First','Second','Third','Fourth'].includes(m.actor)));
    assert.equal(result.decisions.size,0);assert.equal(result.formats.get(size===10?9:10).current,null);
    const baseline=[1,2,3].map(n=>rows(n,{size}));
    const swapped=[4,5,6].map(n=>rows(n,{size,actor:'New recruit',damage:24000}));
    const [decision]=study([...baseline,...swapped]).decisions.get('hunt6');
    assert.match(decision.changes[0],/Replace Amy.*New recruit/);
    assert.equal(study([...baseline,...swapped.map(rs=>rs.map(r=>({...r,lineup:r.lineup.replace('Tester','Other'),actor:r.actor==='Tester'?'Other':r.actor}))) ]).decisions.size,0);
  }
});

async function recentStudy(groups,liveHunt){
  const records=groups.flat().sort((a,b)=>a.hunt.localeCompare(b.hunt));
  ctx.visitCompactEvidenceHunts=compactArchive(()=>records);
  return (await ctx.loadPartyRecommendations(Infinity,undefined,liveHunt)).formats;
}
test('all distinct roster sightings include partial and open hunts and exclude palace and nonmembers',async()=>{
  const groups=Array.from({length:12},(_,i)=>rows(i+1,{actor:'Guest'+i}));
  const open=rows(14,{actor:'Unmeasured'}).filter(r=>r.actor!=='Unmeasured').map(r=>({...r,huntComplete:false}));
  open.push({...open[0],actor:'Shared venom',role:'Unassigned'});
  const palace=rows(16,{actor:'Palace guest'});palace.at(-1).palace=true;
  const formats=await recentStudy([open,...groups,palace]);
  for(const size of [4,9,10]){
    const ranked=formats.get(size).roster.ranked;
    assert.equal(ranked.length,15);
    assert.deepEqual(new Set(ranked.map(r=>r.actor)),new Set(['Bob','Tester','Unmeasured',...Array.from({length:12},(_,i)=>'Guest'+i)]));
    const unseen=ranked.find(r=>r.actor==='Unmeasured');
    assert.equal(unseen.total,null);assert.equal(unseen.slot,'Bench');assert.match(unseen.reason,/weapon unknown/);
  }
});
test('party-only captures produce a provisional nine-person raid, one named tester and a reason for every recruit',async()=>{
  const groups=Array.from({length:8},(_,i)=>rows(i+1,{actor:'Guest'+i,weapon:'blade_'+i,damage:6000*(i+1)}));
  const formats=await recentStudy(groups);
  for(const size of [4,9,10]){
    const {leader,core,ranked,tester,tested}=formats.get(size).roster;
    assert.equal(leader.actor,'Sonia');assert.equal(tested,null);
    assert.equal(core.length,size===4?3:size-2);
    assert.equal(!!tester,size>4);
    assert.equal(new Set([...core,...(tester?[tester]:[])].map(r=>ctx.tierFamily(r.weapon))).size,size-1);
    const guest=ranked.find(row=>row.actor==='Guest7');
    assert.equal(guest.total,800);
    assert.equal(guest.scope,size===4?0:2);assert.equal(guest.basis,'4-person');
    assert.ok(ranked.every(r=>r.reason));assert.equal(ranked.length,10);
  }
});
test('measure individual loadouts from partial groups and pool time, support and independent hunts correctly',async()=>{
  const partial=(n,opts)=>rows(n,opts).filter(r=>r.actor!=='Bob');
  const first=partial(1,{duration:30000,damage:3000});
  const second=first.map(r=>({...r,segment:'part2',id:'part2|'+r.actor}));
  const longer=partial(2,{duration:120000,damage:24000});
  const raid=partial(3,{size:9,damage:1800});
  const archive=await recentStudy([first.concat(second),longer,raid]);
  const amy=size=>archive.get(size).roster.ranked.find(r=>r.actor==='Amy');
  assert.equal(amy(4).hunts,2);assert.equal(amy(4).total,30000/180);
  assert.equal(amy(4).personal,15000/180);assert.equal(amy(4).support,15000/180);
  assert.equal(amy(9).scope,0);assert.equal(amy(9).total,30);
  assert.equal(amy(10).scope,1);assert.equal(amy(10).basis,'9-person');
});
test('unknown historical splits stay unknown, current loadout is used, weapon conflicts identify the chosen owner',async()=>{
  const earlier=rows(1,{actor:'Old',weapon:'sword',damage:1e7});
  const newer=rows(2,{actor:'New',weapon:'sa_san_axe_pp',damage:24000});
  const swap=rows(3,{actor:'Old',weapon:'axe',damage:60}).map(r=>({...r,supportDamage:undefined}));
  const plan=(await recentStudy([earlier,newer,swap])).get(9).roster;
  const old=plan.ranked.find(r=>r.actor==='Old');
  assert.equal(old.total,1);assert.equal(old.personal,null);assert.equal(old.support,null);
  assert.equal(old.weapon,'axe');assert.equal(old.slot,'Bench');assert.match(old.reason,/family with New/);
});
test('one-hunt candidates never remove a tested core and can appear as a separate trial',async()=>{
  for(const size of [4,9]){
    const baseline=[1,2,3].map(n=>rows(n,{size}));
    const challenger=rows(4,{size,actor:'Challenger',weapon:'axe',damage:600000});
    const formats=await recentStudy([...baseline,challenger]);
    const confirmed=formats.get(size).roster;
    assert.equal(formats.get(size).current.hunts,3);
    assert.equal(confirmed.tested.hunts,3);
    assert.ok(confirmed.core.some(row=>row.actor==='Amy'));
    assert.equal(confirmed.trial.challenger.actor,'Challenger');
    assert.equal(confirmed.trial.evidence.pairs,1);
    const recent=Array.from({length:10},(_,i)=>rows(5+i,{size,actor:'New'+i,weapon:'new'+i}));
    const rotated=(await recentStudy([...baseline,challenger,...recent])).get(size).roster;
    assert.equal(rotated.tested.hunts,3);
    assert.ok(rotated.core.some(row=>row.actor==='Amy'));
  }
});

test('legacy checkpoints require a later hunt, and explicit disconnects only supply sightings',async()=>{
  const older=rows(1).map(r=>({...r,huntComplete:false}));
  const disconnect=rows(2,{actor:'Disconnected'}).map(r=>({...r,huntComplete:false,finished:true}));
  const active=rows(3,{actor:'Active'}).map(r=>({...r,huntComplete:false}));
  const ranked=(await recentStudy([older,disconnect,active])).get(9).roster.ranked;
  assert.equal(ranked.find(r=>r.actor==='Amy').hunts,1);
  for(const actor of ['Disconnected','Active'])assert.equal(ranked.find(r=>r.actor===actor).hunts,0);
});

const inferno='Inferno / Hailstorm / Ju Jak Ascent',hellfire='Hellfire / Volcanic Blast / Frostbite';
function mageBuild(n,kit,opts={}){
  return rows(n,opts).map(row=>row.actor==='Amy'?{...row,role:'Mage',kit}:row);
}
function amySkills(formats,size){return formats.get(size).roster.ranked.find(r=>r.actor==='Amy').skills}

test('recommend a complete kit for the exact recruit and weapon, ordering the slots and preferring the requested size',async()=>{
  const groups=[mageBuild(1,'Ambush / Ju Jak Ascent / Hailstorm / Inferno'),mageBuild(2,hellfire,{size:9}),
    mageBuild(3,hellfire,{weapon:'other_weapon',damage:1e9}),mageBuild(4,'Hailstorm / Inferno'),
    mageBuild(5,'Hellfire / Inferno / Hailstorm / Frostbite')];
  const formats=await recentStudy(groups);
  assert.equal(amySkills(formats,4).kit,inferno);
  assert.equal(amySkills(formats,4).basis,'Provisional · 4-person · 1 hunt');
  assert.equal(amySkills(formats,9).kit,hellfire);
  assert.equal(amySkills(formats,10).basis,'Provisional · 9-person · 1 hunt');
});

test('each kit needs its own minute per hunt and each qualifying hunt has one vote',async()=>{
  const within=(part,segment)=>part.map(r=>({...r,segment,id:segment+'|'+r.actor}));
  const mixed=[...within(mageBuild(1,inferno,{duration:45000,damage:1e9}),'one'),
    ...within(mageBuild(1,hellfire,{duration:45000}),'two')];
  assert.equal(amySkills(await recentStudy([mixed]),4).basis,'Modeled damage');
  const repeated=mageBuild(2,hellfire,{duration:30000});
  const segments=[...within(repeated,'three'),...within(repeated,'four')];
  const common=[segments,...[3,4].map(n=>mageBuild(n,hellfire))];
  const open=mageBuild(6,inferno,{damage:1e9}).map(r=>({...r,huntComplete:false}));
  const result=amySkills(await recentStudy([mixed,...common,mageBuild(5,inferno,{damage:1e9}),open]),4);
  assert.equal(result.kit,hellfire);
  assert.equal(result.basis,'Recorded · 4-person · 3 hunts');
  const steady=[1,2,3].map(n=>mageBuild(n,inferno,{damage:12000}));
  const spike=[4,5,6].map(n=>mageBuild(n,hellfire,n===4?{damage:1e9,duration:9e6}:{}));
  assert.equal(amySkills(await recentStudy([...steady,...spike]),4).kit,inferno);
});

test('new class, missing class and an unmeasured raid tester have honest fallback skills',async()=>{
  const latest=mageBuild(2,'').map(r=>r.actor==='Amy'?{...r,role:'Warrior'}:
    r.actor==='Bob'?{...r,role:'Recruit',kit:inferno}:r);
  const formats=await recentStudy([mageBuild(1,inferno),latest]);
  const warrior=amySkills(formats,4);
  assert.match(warrior.basis,/Modeled damage.*Sanctuary/);
  assert.ok(ctx.orderedHuntKit('warrior',warrior.kit));
  assert.equal((await recentStudy([latest])).get(4).roster.ranked.find(r=>r.actor==='Bob').skills.kit,'');
  const raid=rows(1,{size:9}).map(r=>({...r,huntComplete:false}));
  const tester=(await recentStudy([raid])).get(9).roster.tester;
  assert.equal(tester.hunts,0);assert.equal(tester.skills.basis,'Modeled damage');
  assert.ok(ctx.orderedHuntKit('mage',tester.skills.kit));
});

test('adjusted four-person DPS uses known mana time and preserves observed damage and support',async()=>{
  const high=rows(1,{cap:2e6,damage:12000}).map(r=>r.actor==='Amy'?{...r,supportDamage:2000,stats:{skills:{
    'Swing / on-hit':{damage:6000},'Weapon support · spectral leaf':{damage:2000},'proc:midnight_broadsword':{damage:4000}
  }}}:r);
  const low=rows(2,{damage:6000}).map(r=>r.actor==='Amy'?{...r,supportDamage:0,stats:{skills:{Inferno:{damage:6000}}}}:r);
  const unknown=rows(3,{damage:6000}).map(r=>({...r,mana:null,supportDamage:0}));
  const match=(await recentStudy([high,low,unknown])).get(4);
  const amy=match.roster.ranked.find(r=>r.actor==='Amy');
  assert.equal(match.cap,1e6);
  assert.equal(amy.hunts,3);
  assert.equal(amy.observed,24000/180);
  assert.equal(amy.total,17000/120);
  assert.equal(amy.support,1000/120);
  assert.equal(amy.personal,16000/120);
  assert.equal(amy.unknownManaMs,60000);
  assert.ok(Math.abs(amy.manaCoverage-2/3)<1e-12);
});

test('different mana levels can contribute to a timed sample without extending matched lineup tests',()=>{
  const first=rows(1,{duration:40000});
  const second=rows(1,{duration:40000,cap:2e6}).map(r=>({...r,segment:'second'}));
  const combined=[...first,...second].map(r=>r.actor==='Amy'?{...r,supportDamage:0,stats:{skills:{Inferno:{damage:r.damage}}}}:r);
  assert.equal(ctx.summarizePartyHunt(combined),null);
  const pool=ctx.recentRecruitPool([ctx.collectRecruitHunt(combined)]);
  const amy=ctx.buildRecentParty(pool,{size:4,cap:1e6}).ranked.find(r=>r.actor==='Amy');
  assert.equal(amy.hunts,1);
  assert.equal(amy.total,9000/80);
  assert.equal(amy.observed,12000/80);
});

test('adding a low-mana hunt can change weighted four-person picks in the completed-hunt review',async()=>{
  const old=rows(1,{cap:2e6,damage:12000}).map(r=>r.actor==='Amy'?{...r,supportDamage:0,stats:{skills:{Inferno:{damage:12000}}}}:r);
  const newGroup=rows(2,{actor:'Better recruit',damage:9000});
  const records=[...old,...newGroup];
  ctx.visitCompactEvidenceHunts=compactArchive(()=>records);
  const live=(await ctx.loadPartyRecommendations()).formats.get(4);
  assert.equal(live.roster.core[0].actor,'Better recruit');
  assert.equal(live.roster.ranked.find(r=>r.actor==='Amy').total,100);
  const report=(await ctx.loadPartyRecommendations(2e6,'hunt2')).fourReview;
  assert.equal(report.cap,1e6);
  assert.equal(report.changed,true);
  assert.ok(report.members.some(r=>r.actor==='Better recruit'));
});

test('four-person suggestions prefer unknown-mana four-person evidence over raid DPS',async()=>{
  const four=rows(1,{actor:'Four recruit',tester:'Four teammate'})
    .map(row=>({...row,mana:null}));
  const raid=rows(2,{size:9,actor:'Raid recruit',damage:1e9,cap:3e6});
  const format=(await recentStudy([four,raid])).get(4);
  assert.equal(format.cap,3e6);
  assert.deepEqual(Array.from(format.roster.core,r=>r.actor).sort(),['Bob','Four recruit','Four teammate']);
  assert.ok(format.roster.core.every(r=>r.unknownManaMs===60000&&r.observed>0&&r.total===null));
  assert.equal(format.roster.ranked.find(r=>r.actor==='Raid recruit').slot,'Bench');
});

test('a completion outside the four-person format re-evaluates the three recruit and weapon picks',async()=>{
  const records=[...rows(1),...rows(2,{size:9})];
  ctx.visitCompactEvidenceHunts=compactArchive(()=>records);
  const review=(await ctx.loadPartyRecommendations(2e6,'hunt2')).fourReview;
  const screen=(await ctx.loadPartyRecommendations()).formats.get(4).roster;
  assert.equal(review.members.length,3);
  assert.deepEqual(Array.from(review.members,m=>[m.actor,m.weapon]),Array.from(screen.core,m=>[m.actor,m.weapon]));
  assert.equal(new Set(review.members.map(m=>ctx.tierFamily(m.weapon))).size,3);
});

test('both party sizes include a live checkpoint provisionally and retire it when capture ends',async()=>{
  for(const size of [4,9]){
    const complete=rows(1,{size});
    const live=rows(2,{size,actor:'Live recruit',weapon:'axe',damage:15000})
      .map(r=>({...r,huntComplete:false}));
    const recruit=formats=>formats.get(size).roster.ranked.find(r=>r.actor==='Live recruit');
    const checkpoint=await recentStudy([complete,live],'hunt2');
    assert.equal(recruit(checkpoint).total,250);
    assert.equal(recruit(checkpoint).live,true);
    assert.equal(checkpoint.get(size).candidates.size,study([complete]).formats.get(size).candidates.size);
    const unannounced=await recentStudy([complete,live]);
    assert.equal(recruit(unannounced).total,null);
    const disconnected=live.map(r=>({...r,finished:true}));
    assert.equal(recruit(await recentStudy([complete,disconnected],'hunt2')).total,null);
    const finished=live.map(r=>({...r,huntComplete:true}));
    const saved=recruit(await recentStudy([complete,finished]));
    assert.equal(saved.total,250);
    assert.equal(saved.live,false);
  }
});

test('only Dragon 6 measurements inform party picks and max mana on shared physical maps',async()=>{
  for(const size of [4,9]){
    const room='TK060253|';
    const dragon=rows(1,{size,room,cave:'DRAGON_6',actor:'Dragon recruit'})
      .map(r=>({...r,huntComplete:false}));
    const otherTierTail=rows(1,{size,room,cave:'Dragon 5',actor:'Other recruit',cap:5e6,damage:1e9})
      .map(r=>({...r,segment:'off-tier',date:2e6,offsetMs:60000}));
    const other=rows(3,{size,room,cave:'Dragon 7',actor:'Fast recruit',cap:9e6,damage:1e9});
    const legacy=rows(4,{size,room,cave:'dragon',actor:'Legacy recruit',cap:10e6,damage:1e9});
    const formats=await recentStudy([dragon,otherTierTail,other,legacy]);
    const lineup=formats.get(size);
    assert.equal(lineup.current.hunts,1);
    assert.equal(lineup.roster.ranked.find(r=>r.actor==='Dragon recruit').total,100);
    assert.ok(lineup.roster.ranked.every(r=>!['Other recruit','Fast recruit','Legacy recruit'].includes(r.actor)));
    assert.equal(formats.get(4).cap,1e6);
    const early=await ctx.loadPartyRecommendations(1e6,'hunt1');
    assert.equal(early.reviewedSizes.length,0);
    const completed=await ctx.loadPartyRecommendations(2e6,'hunt1');
    assert.deepEqual(Array.from(completed.reviewedSizes),[size]);
  }
});

test('Wayfare recommendations pool only explicitly recorded Dragon 6 hunts',async()=>{
  function capture(n,cave,auto,xp){
    const casts=auto?[['wayfare_poet',4,6]]:[];
    return {...rows(n,{cave,room:'TK060253|'})[0],xp,charmXp:0,
      control:JSON.stringify([[],casts,[]]),heldControl:JSON.stringify([1,1,99,[],[],casts]),
      stats:{wayfare:{auto:auto?1:0,manual:0}}};
  }
  const records=[capture(1,'DRAGON_6',false,1000),capture(2,'Dragon 6',true,1100),
    capture(3,'Dragon 7',false,1000),capture(4,'Dragon 7',true,900)];
  ctx.visitCompactEvidenceHunts=compactArchive(()=>records);
  const study=await ctx.loadPartyRecommendations();
  assert.equal(study.wayfare.length,1);
  assert.equal(study.wayfare[0].cave,'Dragon 6');
  assert.equal(study.wayfare[0].gain.pairs,1);
});

test('lineup progress uses charm-free whole-party XP and keeps contradictory DPS visible',()=>{
  const baseline=[1,2,3].map(n=>rows(n,{damage:6000,xp:1000}));
  const trials=[4,5,6].map(n=>rows(n,{actor:'Challenger',weapon:'axe',damage:12000,xp:1500})
    .map(row=>({...row,charmXp:1000,kills:14,combatMs:48000,other:[{side:'Incoming',damage:300}]})));
  const hunts=[...baseline,...trials];
  const progression=study(hunts);
  assert.equal(progression.decisions.size,0);
  const [challenger]=progression.formats.get(4).challenges;
  assert.equal(challenger.evidence.gain,-50);
  const sample=challenger.evidence.dates[0].challenger;
  assert.equal(sample.xpPerHour,30000);
  assert.ok(sample.sentryDps>challenger.evidence.dates[0].incumbent.sentryDps);
  assert.equal(sample.killsPerMinute,14);
  assert.equal(sample.combatShare,.8);
  assert.equal(sample.sentryShare,1);
  assert.equal(sample.incomingDps,5);
  assert.equal(challenger.candidate.outcomes.xpPerHour.lowerQuartile,30000);
  assert.equal(study(hunts,'dps').decisions.size,1);
});

test('observed differences in teammates, Sonia gear, and distant or overlapping hunts block matched promotion',()=>{
  const baseline=[1,2,3].map(n=>rows(n,{xp:1000}));
  const overrides=[
    (n)=>rows(n,{actor:'Challenger',weapon:'axe',xp:2000,bag:'Other bag'}),
    (n)=>rows(n,{actor:'Challenger',weapon:'axe',xp:2000,teamKit:'Other kit'}),
    (n)=>rows(n,{actor:'Challenger',weapon:'axe',xp:2000}).map(row=>({...row,heldControl:undefined})),
    (n)=>rows(n+1000,{actor:'Challenger',weapon:'axe',xp:2000}),
    (n)=>rows(n,{actor:'Challenger',weapon:'axe',xp:2000}).map(row=>({...row,started:1,date:row.date+5e6})),
    (n)=>rows(n,{actor:'Challenger',weapon:'axe',xp:2000,tester:'Other recruit'}),
  ];
  for(const override of overrides){
    const result=study([...baseline,...[4,5,6].map(override)]);
    assert.equal(result.decisions.size,0);
    assert.equal(result.formats.get(4).challenges.length,0);
  }
});

test('raid Sentry DPS includes the rotating tester',()=>{
  const result=study([rows(1,{size:9,damage:6000,testDamage:12000})],'dps');
  const candidate=result.formats.get(9).current;
  assert.equal(candidate.rates[0],1000);
  assert.equal(candidate.members.length,8);
});

test('non-Sentry and unavailable recruits retain sightings while legal alternates keep observed evidence',async()=>{
  const offSentry=rows(10,{actor:'Scout',weapon:'scout_weapon'}).map(row=>({...row,archiveSentryOnly:true,sentryRoom:false}));
  const runs=[rows(1,{actor:'Amy',weapon:'alternate'}),rows(2,{actor:'Amy',weapon:'sword'}),offSentry];
  const records=runs.flat().sort((a,b)=>a.hunt.localeCompare(b.hunt));
  ctx.visitCompactEvidenceHunts=compactArchive(()=>records);
  const format=(await ctx.loadPartyRecommendations(Infinity,undefined,undefined,{unavailable:['Amy']})).formats.get(4);
  const scout=format.roster.ranked.find(row=>row.actor==='Scout');
  assert.equal(scout.hunts,0);
  assert.equal(scout.weapon,'scout_weapon');
  const amy=format.roster.ranked.find(row=>row.actor==='Amy');
  assert.equal(amy.slot,'Bench');
  assert.equal(amy.alternates[0].weapon,'alternate');
  assert.equal(amy.alternates[0].ms,60000);
  assert.equal(amy.alternates[0].huntIds[0],'hunt1');
});

test('top ten whole parties retain raid test slots and their observed gear',()=>{
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/party-combos.js','utf8'),ctx);
  const groups=Array.from({length:12},(_,i)=>rows(i+1,{size:9,tester:'Tester'+i,xp:100+i,bag:'bag_'+i}));
  const format=study(groups,'xp').formats.get(9);
  const list=ctx.rankedPartyCombos({ranked:[]},format,false,['Tester11']);
  assert.equal(list.length,10);
  assert.equal(list[0].members.length,8);
  assert.ok(list[0].members.some(m=>m.actor==='Tester10'));
  assert.equal(list[0].bag[0],'bag_10');
  assert.ok(list.every((r,i)=>i===0||list[i-1].score>=r.score));
});

test('modeled combinations use distinct families and rank complete parties by projected subtotal',()=>{
  vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/party-combos.js','utf8'),ctx);
  const ranked=Array.from({length:7},(_,i)=>({actor:'R'+i,weapon:'weapon_'+i,projected:i+1}));
  ranked.push({actor:'other',weapon:'weapon_6',projected:9});
  const list=ctx.projectedCombos(ranked,3,true,new Set(['R5']));
  assert.equal(list.length,10);
  assert.equal(list[0].score,18);
  assert.ok(list.every(r=>new Set(r.members.map(m=>m.weapon)).size===3));
});
