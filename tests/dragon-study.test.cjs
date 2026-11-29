const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({self:{}});
const load=f=>vm.runInContext(fs.readFileSync((f.startsWith('dragon-')?'tools/dragon6/':'IdleTK-Browser-Meter/')+f,'utf8'),c,{filename:f});
c.importScripts=(...files)=>files.forEach(load);
load('dragon-worker.js');
const get=s=>vm.runInContext(s,c);
test('326 unique ordered subsets, with reachable targets, marked HP and facing as tiebreakers',()=>{
  const rules=c.dragonPolicies();
  assert.equal(rules.length,326);assert.equal(new Set(rules.map(r=>r.join(','))).size,326);
  assert.deepEqual([0,1,2,3,4,5].map(n=>rules.filter(r=>r.length===n).length),[1,5,20,60,120,120]);
  const mobs=[[1,0,5,false,false,true],[0,1,30,false,true,false],[0,1,10,false,true,true],[5,0,50,true,false,false]];
  const hp=mobs.map(m=>m[2]),actor=[0,0,'right'];
  assert.equal(c.dragonTarget(mobs,hp,actor,1,['boss','highest']),1);
  assert.equal(c.dragonTarget(mobs,hp,actor,9,['boss','highest']),3);
  assert.equal(c.dragonTarget(mobs,hp,actor,1,['marked','highest']),2);
  assert.equal(c.dragonTarget(mobs,hp,actor,1,[]),0);
  assert.equal(c.dragonTarget(mobs,[0,0,0,0],actor,9,['quest']),-1);
});
test('gear catalogs resolve exact editions, both hand slots, and confirmed Sa san+++ cards',()=>{
  assert.equal(get('dragonBestGear.helm.length'),40);assert.equal(get('dragonBestGear.hand.length'),43);
  assert.equal(c.dragonHandPairs().count,946);
  const gear=c.dragonEquipped({heldControl:JSON.stringify([0,0,99,[
    ['3','sa_san_tao_stone_ppp'],['4','sa_san_purified_water_ppp'],['5','sa_san_purified_water_ppp']]])});
  assert.equal(gear.mana,144000+316200*2);assert.equal(gear.will,77+126*2);
  assert.equal(c.dragonEquipped({heldControl:'[]'}),null);
  assert.equal(get("dragonItems.get('sa_san_ju_jak_helm_ppp').mana"),76800);
  assert.equal(get("dragonItems.get('sa_san_tiger_skull_helm_ppp').vita"),108000);
  const options=get('dragonAssumptions');
  const room={nearby:4,targets:10,wakeHit:1000,vita:10000};
  assert.ok(c.dragonHelmProc('musical_charm',options,room).dps>0);
  assert.equal(c.dragonHelmProc('musical_charm',{...options,incoming:0},room).dps,0);
  assert.ok(c.dragonHelmProc('bear_helm',options,room).healing>0);
});
function rows(id,ms=60000){
  return ['Sonia','A','B','C'].map((actor,i)=>({id:id+'|'+actor,segment:id,hunt:id,actor,size:4,duration:ms,
    source:'Capture',room:'TK060255|TK060250',roomName:'Scales 6',cave:'Dragon 6',lfg:6,
    role:i?'mage':'Player',lineup:'A / B / C',kit:'Inferno / Hailstorm / Ju Jak Ascent',
    weapon:['dark_staff','destiny_spear','white_moon_axe','zibong_staff'][i],huntComplete:!i,started:1,date:ms+1,
    damage:i?1000:0,supportDamage:0,mana:{ms,capMin:1e7,capMax:1e7},maxVita:8e6,
    stats:{skills:i?{Inferno:{damage:1000,hits:25,casts:10}}:{},activations:{
      ['Natural|'+(i===1?'destiny_spear':'white_moon_axe')]:{linked:6,points:[[1,1],[8,1]]},
      ['Retribution|'+(i===1?'destiny_spear':'white_moon_axe')]:{linked:2,points:[[3,1]]}}}}));
}
test('session clocks, reach histograms, invalid hunts and isolated format transfer',()=>{
  const a=rows('a'),h=c.dragonSession(a),room=[...h.rooms.values()][0];
  assert.equal(h.ms,60000);assert.equal(room.natural.get(8),3);
  assert.equal(c.dragonExpected(c.dragonDistribution(room.natural),2),1.5);
  assert.equal(c.dragonSession([...a,{...a[0],palace:true}]),null);
  assert.equal(c.dragonSession(rows('b',59999)),null);
  assert.equal(c.dragonSession(a.map(r=>({...r,cave:'Dragon 5'}))),null);
  const raid=c.dragonProfile([h],9),party=c.dragonProfile([h],4);
  assert.equal(raid.sourceSize,4);assert.equal(raid.rooms[0].rates.size,0);assert.ok(party.rooms[0].rates.size>0);
  const nine=c.dragonProfile([h,{...h,id:'r',size:9}],9);assert.equal(nine.sourceSize,9);assert.equal(nine.hunts,1);
  assert.equal(c.dragonProfile([],9),null);
});
test('halving enumerates every build, keeps ten, and calculates one shared leader gear delta per trio',()=>{
  const profile=c.dragonProfile([c.dragonSession(rows('a'))],4),rounds=[];
  const weapons=['white_moon_axe','destiny_spear','zibong_staff','unmeasured_weapon'];
  assert.equal(new Set(c.dragonCandidates(weapons).map(b=>b.id)).size,128);
  const res=c.dragonHalving(weapons,profile,get('dragonAssumptions'),r=>rounds.push(r.steps.at(-1).kept));
  assert.deepEqual(rounds,[64,32,16,10]);assert.equal(res.finalists.length,10);
  assert.ok(res.finalists.every((a,i,all)=>!i||a.score<=all[i-1].score));
  const groups=c.dragonGroups(res,profile);assert.ok(groups.length>0);
  assert.ok(groups.every(g=>new Set(g.ids.map(id=>id.split('|').at(-1))).size===3));
  const score=c.dragonLineupScores([groups[0].ids],profile,res.gear.all)[0];
  assert.equal(score.score,score.recruit+score.gear.leaderDelta);
});
test('full-party top tens match exhaustive legal rosters for three and eight seats under one gear set',()=>{
  const gear=[{mana:9,vita:0,leaderDelta:-3},{mana:0,vita:5,leaderDelta:5},{mana:0,vita:0,leaderDelta:0}];
  const builds=Array.from({length:18},(_,i)=>({id:'build'+String(i).padStart(2,'0'),weapon:'w'+Math.floor(i/2),
    base:20+i*3,manaSlope:(i*7)%11,vitaSlope:(i*13)%17}));
  for(const seats of [3,8]){
    const expected=[];
    function visit(start,ids,used){
      if(ids.length===seats){
        const score=Math.max(...gear.map(g=>g.leaderDelta+ids.reduce((s,b)=>s+b.base+b.manaSlope*g.mana+b.vitaSlope*g.vita,0)));
        expected.push({key:ids.map(b=>b.id).sort().join('~'),score});return;
      }
      for(let i=start;i<builds.length;i++)if(!used.includes(builds[i].weapon))visit(i+1,[...ids,builds[i]],[...used,builds[i].weapon]);
    }
    visit(0,[],[]);
    expected.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
    const ranked=c.dragonRankLineups(builds,gear,seats);
    assert.deepEqual(Array.from(ranked,r=>({key:r.key,score:r.score})),expected.slice(0,10));
  }
  const data=rows('leader');data[0].damage=7500;
  assert.equal(c.dragonProfile([c.dragonSession(data)],9).ref.leaderDps,125);
  delete data[0].damage;
  assert.equal(c.dragonProfile([c.dragonSession(data)],4).ref.leaderDps,null);
});
