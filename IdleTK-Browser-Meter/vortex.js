// IdleTK 87d6a3798098. Rank and forging change stats, not the legendary effect.
const vortexDrops=[
  ['Assassin','luck_amulet','ghalebs_kris','Lucky break','Roll twice. A 10% roll starts +50% for 5s, then rests 7s. Other improved rolls excluded.'],
  ['Magus','archmagus_staff','magus_scroll','Echo','25% of damaging spells repeat at half strength after 1s.'],
  ['Hunter','ravage_sword','bone_charm','Open wounds','Player hits gain 4% per existing wound, up to eight. Half spread on death.'],
  ['Hillmen','hand_drum','chakram','War drum','Every fifth eligible player or ally attack repeats. Ally repeats need a surviving target.'],
  ['Anchorite','spirit_mask','bloodbane','Turned curse','+15% against cursed foes. Hits can mark them for 30s. Reflected armor penalties excluded.'],
  ['Wind','daemon_heart','gale_fan','Second heart','+20% while the death save is ready. A save disables it for 15 minutes.'],
  ['Shadow','ceremonial_blade','occult_sphere','Shadow self','10% roll, 12s cooldown. Repeats eligible group damage at half strength for 8s.'],
  ['Bandit','demented_lance','royal_seal','Royal escort','Banks 30% while standing. Strikes every 2s, returns 20s after falling.'],
  ['Dread','lurid_eye','soothsayer_staff','Dread gaze','+30% against nearby foes below half health. Normal foes also cower.'],
  ['Greyhand','steel_bracelet','bloodlust','Iron grip','+0.7% per point beyond −50 armor, including past −80. Caps at 30%.'],
  ['Earth','ardent_spear','mystic_herb','Thornbloom','+30% within two tiles. Once per second per covered target, the higher of 15% mana and 8% vita before defense.'],
  ['Water','sea_staff','claw','High tide','Banks 25% for 15s, split across enemies. Tide and escort do not feed either bank.']
];
const vortexHands=new Set(['luck_amulet','hand_drum','spirit_mask','daemon_heart','lurid_eye','steel_bracelet']);
const vortexGear=vortexDrops.flatMap(([cave,id,rare,effect,note])=>[
  {id,cave,effect,note,slot:vortexHands.has(id)?'Hand':'Weapon'},
  {id:rare,cave,slot:vortexHands.has(id)?'Weapon':'Hand',note:'Rare · stat bonuses only'}
]);
for(const [rank,set] of ['ice','warded','dread'].entries()){
  for(const suffix of ['platemail','platemail_dress','armor','armor_dress','garb','skirt','robes','gown']){
    const prefix=set==='ice'&&['robes','gown'].includes(suffix)?'icebound':set;
    vortexGear.push({id:prefix+'_'+suffix,cave:['Oh san','Yuk san','Chil san'][rank],slot:'Armor',note:'Armor · stat bonuses only'});
  }
}
const vortexIds=new Set(vortexGear.map(g=>g.id));
// Unforged Yuk and Chil cards, in the same order as the drop table.
const vortexRankMana={};
vortexGear.slice(0,24).forEach(({id},i)=>{
  const yuk=[18,0,164,87,82,-20,54,82,54,137,-10,27,109,79,82,18,72,137,36,55,109,36,82,0];
  const chil=[72,0,328,348,164,-82,215,164,215,273,-41,55,218,317,164,72,287,273,143,109,218,143,164,0];
  vortexRankMana['yuk_san_'+id]=yuk[i]*10000;
  vortexRankMana['chil_san_'+id]=chil[i]*10000;
});
const vortexManaKey='poet-vortex-mana-87d6';
function vortexCatalogIds(){
  return vortexGear.flatMap(g=>g.slot==='Armor'?[g.id]:['','oh_san_','yuk_san_','chil_san_'].map(p=>p+g.id));
}
function readVortexMana(scene,ids){
  const result={};
  for(const id of ids)try{
    const def=scene.inventorySystem?.getByIdentifier?.(id);
    if(def?.identifier===id&&Number.isFinite(def.mana??0))result[id]=def.mana??0;
  }catch{/* Some editions are unavailable during scene setup. */}
  return result;
}
function vortexRate(id,p){
  const coverage=p.cover/100,eligible=p.eligible/100;
  switch(id){
    case 'luck_amulet':return .5*5/(12+p.interval/.19);
    case 'archmagus_staff':return .25*.5*p.spells/100;
    case 'ravage_sword':return .04*p.wounds*p.player/100;
    case 'hand_drum':return eligible/5;
    case 'spirit_mask':return .15*coverage;
    case 'daemon_heart':return .2*coverage;
    case 'ceremonial_blade':return eligible*.5*8/(12+p.interval/.1);
    case 'demented_lance':return .30*coverage;
    case 'lurid_eye':return .30*p.low/100;
    case 'steel_bracelet':return Math.min(.30,.007*Math.max(0,-50-p.armor));
    case 'ardent_spear':return coverage*(.3+p.targets*Math.max(.15*p.mana,.08*p.vita)*p.retained/100/p.dps);
    case 'sea_staff':return .25;
    default:return null;
  }
}
function vortexGrade(rate){
  return !Number.isFinite(rate)?'—':rate>=.25?'S':rate>=.18?'A':rate>=.10?'B':rate>=.05?'C':'D';
}
// One group clock per Sentry segment. Snapshot the actual item editions, including
// the order of bag relics and companions. Pool repeated visits within each hunt.
function vortexVisits(rows){
  const segments=new Map(),visits=new Map();
  for(const r of rows){
    if(r.source!=='Capture'||!r.segment||r.sentryRoom!==true||!(r.sentryMs>60000))continue;
    if(!segments.has(r.segment))segments.set(r.segment,[]);
    segments.get(r.segment).push(r);
  }
  for(const group of segments.values()){
    const p=group.find(r=>r.role==='Player');
    if(!p||!p.cave||/^vortex[ _]?[a-z]+$/i.test(p.cave)||!p.weapon||!p.hunt||!p.actor||!p.size||!p.heldControl||!p.control)continue;
    if(group.some(r=>r.sentryMs!==p.sentryMs||!Number.isFinite(r.damage)||r.damage<0))continue;
    const roster=group.filter(r=>r.role==='Player'||(p.lineup||'').split(' / ').includes(r.actor));
    if(new Set(roster.map(r=>r.actor)).size!==p.size||roster.length!==p.size)continue;
    let held,control;
    try{held=JSON.parse(p.heldControl);control=JSON.parse(p.control)}catch{continue}
    if(!Array.isArray(held)||!Array.isArray(control))continue;
    const [hp,mana,level,worn,bag,skills]=held;
    if(!hp||!mana||!level||!Array.isArray(worn)||!Array.isArray(bag)||!Array.isArray(skills)||
       !Array.isArray(control[2])||worn.some(x=>!Array.isArray(x)||typeof x[1]!=='string'||!x[1])||bag.some(id=>typeof id!=='string')||
       roster.some(r=>!identifiedPartyWeapon(r.weapon)))continue;
    const slots=[['main',p.weapon],...worn.map(([k,id,work])=>['worn '+k,id,work]),
      ...bag.map((id,i)=>['bag '+(i+1),id]),...roster.filter(r=>r!==p).map(r=>['recruit '+r.actor,r.weapon])];
    slots.sort((a,b)=>a[0].localeCompare(b[0]));
    const party=roster.map(r=>[r.actor,r.position,r.role,r.kit]).sort();
    const base=[p.actor,p.cave,p.room,hp,mana,level,skills,party,p.partyMode,group.find(r=>r.targetRules)?.targetRules,p.vortexBuild];
    const key=JSON.stringify([p.hunt,base,slots]);
    if(!visits.has(key))visits.set(key,{base,slots,cave:p.cave,hunt:p.hunt,ms:0,damage:0,direct:{}});
    const v=visits.get(key);
    v.ms+=p.sentryMs;
    for(const r of group){
      v.damage+=r.damage;
      for(const [label,s] of Object.entries(r.stats?.skills||{})){
        const bucket=tierWeaponBucket(label);
        if(!bucket||bucket.support||!vortexIds.has(bucket.id))continue;
        v.direct[bucket.id]=(v.direct[bucket.id]??0)+(Number.isFinite(s.damage)?s.damage:NaN);
      }
    }
  }
  return [...visits.values()];
}
function vortexStudy(visits){
  const controls=new Map(),result=new Map();
  const relevant=new Set(visits.flatMap(v=>v.slots.filter(s=>vortexIds.has(tierFamily(s[1]))).map(s=>s[0])));
  const reading=id=>{
    if(!result.has(id))result.set(id,{samples:[],damage:0,ms:0,tagged:0,unknown:false});
    return result.get(id);
  };
  for(const v of visits){
    const ids=new Set(v.slots.map(s=>tierFamily(s[1])).filter(id=>vortexIds.has(id)));
    for(const id of ids){
      const r=reading(id);
      r.ms+=v.ms;r.damage+=v.damage;
      if(id in v.direct){
        if(Number.isFinite(v.direct[id]))r.tagged+=v.direct[id];else r.unknown=true;
      }
    }
    for(const [i,[slot,item]] of v.slots.entries()){
      if(!relevant.has(slot))continue;
      const key=JSON.stringify([v.base,slot,v.slots[i][2],v.slots.filter((_,j)=>i!==j)]);
      if(!controls.has(key))controls.set(key,new Map());
      const variants=controls.get(key);
      if(!variants.has(item))variants.set(item,[]);
      variants.get(item).push({hunt:v.hunt,dps:v.damage*1000/v.ms,slot,cave:v.cave});
    }
  }
  const median=values=>{
    values.sort((a,b)=>a-b);
    return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
  };
  for(const variants of controls.values())for(const [item,a] of variants){
    const id=tierFamily(item);
    if(!vortexIds.has(id))continue;
    for(const [other,b] of variants){
      if(tierFamily(other)===id)continue;
      const unique=(x,y)=>x.filter(s=>!y.some(t=>s.hunt===t.hunt));
      const left=unique(a,b),right=unique(b,a);
      if(!left.length||!right.length)continue;
      const before=median(right.map(s=>s.dps)),after=median(left.map(s=>s.dps));
      if(!(before>0))continue;
      const delta=after-before;
      reading(id).samples.push({item,other,cave:a[0].cave,slot:a[0].slot,delta,rate:delta/before,
        n:left.length,m:right.length,high:Math.max(...left.map(s=>s.dps))-Math.min(...right.map(s=>s.dps)),low:Math.min(...left.map(s=>s.dps))-Math.max(...right.map(s=>s.dps))});
    }
  }
  for(const r of result.values())r.samples.sort((a,b)=>Math.min(b.n,b.m)-Math.min(a.n,a.m)||b.n+b.m-a.n-a.m||a.other.localeCompare(b.other));
  return result;
}
