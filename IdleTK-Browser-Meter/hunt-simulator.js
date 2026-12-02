// Each recruit selects one move from each slot. Always-on moves do not identify a kit.
const buildSlots={
  warrior:[['Berserk','Rage'],['Whirlwind','Push'],['Invincibility','Sanctuary']],
  rogue:[['Invisible','Venom Blade'],['Lethal Strike','Desperate Attack'],['Set Trap','Drain Room']],
  mage:[['Inferno','Hellfire'],['Volcanic Blast','Hailstorm'],['Frostbite','Ju Jak Ascent']],
  poet:[['Sea Breeze','Heal'],['Son-Kal','Tornado'],['Requiem','Awe']]
};
// Rank-six recruit coefficients from formulas.js; the weapon table supplies chance and rest.
const huntWeaponModels = {
  white_moon_axe: [2.5, 0, 1], flameblade: [1, 0, 1], destiny_spear: [.6, 0, Infinity],
  zibong_staff: [.5, 0, Infinity], winter_scepter: [.2, .08, Infinity],
  bluestones_cutlass: [.4, 0, Infinity], sea_witchs_blade: [.48, 0, Infinity],
  big_axe: [.65, 0, 5], stone_axe: [.5, 0, 8], midnight_broadsword: [0, .5, 8],
  dark_scimitar: [0, 1.5, 1], sevenleaf_sword: [1.6, 0, 1], faerie_light: [.55, 0, 1],
  nimble_blade: [.35, 0, 1], molten_blade: [0, .155, Infinity], serpent_fan: [.35, .35, 1]
};
const simDirectMoves=new Set(['Hellfire','Inferno','Hailstorm','Volcanic Blast','Whirlwind','Push','Lethal Strike','Desperate Attack','Drain Room','Son-Kal','Tornado','Requiem','Ambush']);
const huntSimDefaults = {mana:8e6,vita:6e6,targets:12,forcedTargets:12,nearby:4,cardinal:1,castRate:1,swings:2,
  swingDps:2e6,forceSec:24,seconds:300,skillScale:1,weaponScale:1};
function simulatedKits(role) {
  const [first,second,third]=buildSlots[role];
  return first.flatMap(a=>second.flatMap(b=>third.map(c=>[a,b,c])));
}
function orderedHuntKit(role,kit) {
  if(!Object.hasOwn(buildSlots,role))return null;
  const selected=String(kit||'').split(' / ');
  const slots=buildSlots[role].map(slot=>slot.filter(move=>selected.includes(move)));
  return slots.every(slot=>slot.length===1)?slots.flat():null;
}
// An ordinary roll is made on equally spaced eligible events. Retribution resets the
// rest and also forces its own activation. A forced event never rolls the natural chance.
function huntProcCounts(def,step,forceSec,seconds) {
  const ticks=Math.round(step*1000),end=Math.round(seconds*1000),force=Math.round(forceSec*1000);
  if(ticks<1||end<=0)throw Error('The event interval and duration must be positive.');
  const delay=Math.max(1,Math.ceil(def.icdMs/ticks)),releases=new Float64Array(delay);
  let ready=1,natural=0,cycle=0;
  for(let i=1;i*ticks<=end;i++){
    const next=force?Math.floor(i*ticks/force):0;
    if(next!==cycle){ready=1;releases.fill(0);cycle=next}
    const slot=i%delay;
    ready+=releases[slot];
    const success=ready*def.chance;
    natural+=success;ready-=success;releases[slot]=success;
  }
  return {natural,forced:force?Math.floor(end/force):0};
}
function huntKitDamage(role,kit,s,size,areaHits) {
  // Base damage here assumes the level-based mana floor is inactive and Valor is 1.
  const pool=size>4?Math.max(s.mana,s.vita/2):s.mana;
  const base=pool*s.skillScale,n=Math.min(s.targets,s.nearby);
  if(!s.targets||!n)return {skill:0,swing:0};
  // Long-run average coverage. Unknown DoT ownership, target HP and defensive
  // effects have no damage term. Several kits can therefore share a score.
  const effects={
    Hellfire:.30/10,Inferno:.255*(.65+.35*n)/15,
    Hailstorm:.465*(.75*Math.min(n,2)+.25*n)/12,'Volcanic Blast':.285*Math.min(s.cardinal,5,n)/10,
    Whirlwind:.3375*Math.min(8,n)/11,Push:.525*n/20,
    'Lethal Strike':(.5625+.5*.15*(n-1))/14,'Desperate Attack':.825/18,
    'Drain Room':.0975*n/15,'Son-Kal':1.315/8,Tornado:.435*(.45+.55*n)/12,Requiem:.6/10
  };
  if (areaHits) {
    for (const [move, rate] of Object.entries(areaHits)) effects[move] = rate;
  }
  const ascent=kit.includes('Ju Jak Ascent')?1+.65*Math.min(1,7/24*s.castRate):1;
  const rageStages=Math.min(4,Math.floor(s.seconds/30));
  let rageTime=0;
  for(let i=1;i<=rageStages;i++)rageTime+=Math.max(0,s.seconds-i*30);
  const swingBonus=kit.includes('Berserk')?.5*6/16:kit.includes('Rage')?.07*rageTime/s.seconds:
    kit.includes('Invisible')?5/18:0;
  // Ambush is an always-on Rogue attack, separate from the three selected slots.
  const skill=(kit.reduce((sum,move)=>sum+(effects[move]||0),0)+(role==='rogue'?.675/14:0))*base*ascent*s.castRate;
  return {skill,swing:s.swingDps*(1+swingBonus)*ascent};
}
function huntSimCatalog(s,size,weapons=Object.keys(huntWeaponModels)) {
  const rows=[];
  for(const weapon of new Set(weapons)){
    const gearOnly=personalProcStaves.has(weapon);
    if(!Object.hasOwn(huntWeaponModels,weapon)){
      for(const role of Object.keys(buildSlots))for(const kit of simulatedKits(role)){
        const {skill,swing}=huntKitDamage(role,kit,s,size);
        rows.push({weapon,role,kit,partial:true,natural:gearOnly?0:null,forced:gearOnly?0:null,skill,swing,total:skill+swing});
      }
      continue;
    }
    const [mana,vita,cap]=huntWeaponModels[weapon],def=weaponData[weapon];
    const perTarget=(mana*s.mana+vita*s.vita)*s.weaponScale;
    const counts=huntProcCounts(def,1/s.swings,s.forceSec,s.seconds);
    const reach=weapon==='big_axe'?s.cardinal:s.nearby;
    const naturalTargets=Number.isFinite(cap)&&cap>1?Math.min(cap,reach,s.targets):Math.min(cap,s.targets);
    const natural=counts.natural*perTarget*naturalTargets/s.seconds;
    const forcedHit=Math.max(perTarget,Math.max(.75*s.mana,.30*s.vita)*s.weaponScale);
    const forced=counts.forced*forcedHit*s.forcedTargets/s.seconds;
    for(const role of Object.keys(buildSlots))for(const kit of simulatedKits(role)){
      const {skill,swing}=huntKitDamage(role,kit,s,size);
      rows.push({weapon,role,kit,natural,forced,skill,swing,total:natural+forced+skill+swing});
    }
  }
  return rows;
}
function simFits(row,slot){
  return (!row.partial||row.weapon===slot.weapon)&&(!slot.weapon||row.weapon===slot.weapon)&&(!slot.role||row.role===slot.role)&&
    (!slot.kit||slot.kit.every((skill,index)=>!skill||skill===row.kit[index]));
}
// Maximum-weight matching. Process each family once, keeping the highest-scoring
// assignment for every subset of filled recruit slots. The leader occupies no bit.
function optimizeHunt(catalog,slots){
  const choices=new Map();
  for(const row of catalog){
    if(!choices.has(row.weapon))choices.set(row.weapon,Array(slots.length).fill(null));
    const best=choices.get(row.weapon);
    slots.forEach((slot,i)=>{if(simFits(row,slot)&&(!best[i]||row.total>best[i].total))best[i]=row});
  }
  const states=Array(1<<slots.length).fill(null);
  states[0]={score:0,prev:null};
  for(const best of choices.values()){
    for(let mask=states.length-2;mask>=0;mask--){
      const prev=states[mask];if(!prev)continue;
      for(let i=0;i<best.length;i++){
        const bit=1<<i,row=best[i];if(mask&bit||!row)continue;
        const next=mask|bit,score=prev.score+row.total;
        if(!states[next]||score>states[next].score)states[next]={score,prev,row,i};
      }
    }
  }
  let node=states.at(-1);if(!node)return null;
  const score=node.score,members=Array(slots.length);
  while(node.prev){members[node.i]=node.row;node=node.prev}
  return {score,members};
}
// Isolate one weapon, one selected skill, or a class replacement with the same
// weapon. Report outgoing tracked weapon support alongside the direct model change.
function huntSwapTrials(catalog,members) {
  const trials=[];
  members.forEach((member,i)=>{
    if(!member.kit)return;
    const before=catalog.find(row=>simFits(row,member));
    if(!before||before.partial)return;
    const occupied=new Set(members.filter((_,j)=>i!==j).map(m=>m.weapon));
    for(const row of catalog){
      if(row.partial||occupied.has(row.weapon))continue;
      const weaponChanged=row.weapon!==before.weapon,classChanged=row.role!==before.role;
      const changes=row.kit.filter((move,j)=>move!==before.kit[j]).length;
      if(weaponChanged?(classChanged||changes):!classChanged&&changes!==1)continue;
      const gain=row.total-before.total;
      if(gain<=1)continue;
      trials.push({actor:member.actor,before,after:row,gain,
        support:weaponChanged?member.weaponSupport:0,kind:weaponChanged?'Weapon':classChanged?'Class':'Skill'});
    }
  });
  return trials.sort((a,b)=>b.gain-a.gain);
}
