// Each recruit selects one move from each slot. Always-on moves do not identify a kit.
const buildSlots={
  warrior:[['Berserk','Rage'],['Whirlwind','Push'],['Invincibility','Sanctuary']],
  rogue:[['Invisible','Venom Blade'],['Lethal Strike','Desperate Attack'],['Set Trap','Drain Room']],
  mage:[['Inferno','Hellfire'],['Volcanic Blast','Hailstorm'],['Frostbite','Ju Jak Ascent']],
  poet:[['Sea Breeze','Heal'],['Son-Kal','Tornado'],['Requiem','Awe']]
};
const procModels={white_moon_axe:{mult:2.5},flameblade:{mult:1},destiny_spear:{mult:.6,area:true},zibong_staff:{mult:.5,area:true}};
function simulateWeapon(id,mana,targets,hitSec,forceSec,seconds){
  const def=weaponData[id],model=procModels[id],step=Math.round(hitSec*1000),force=Math.round(forceSec*1000);
  const end=seconds*1000,delay=Math.ceil(def.icdMs/step);
  // Probability mass from a successful roll returns to the ready pool after the cooldown.
  let releases=new Map(),readyMass=1,natural=0,lastForce=0;
  for(let i=1;i*step<=end;i++){
    const forceCount=force?Math.floor(i*step/force):0;
    if(forceCount>lastForce){releases.clear();readyMass=1;lastForce=forceCount}
    readyMass+=releases.get(i)||0;releases.delete(i);
    const success=readyMass*def.chance;readyMass-=success;natural+=success;releases.set(i+delay,success);
  }
  const forced=force?Math.floor(end/force):0,perHit=mana*model.mult;
  const naturalDps=natural*perHit*(model.area?targets:1)/seconds,forcedDps=forced*perHit*targets/seconds;
  return {natural,forced,naturalDps,forcedDps,total:naturalDps+forcedDps};
}
function renderScenario(){
  const output=$('simResult');output.replaceChildren();
  const inputs=['simMana','simTargets','simHit','simForced','simDuration'].map(id=>$(id).valueAsNumber);
  const rows=[$('simA').value,$('simB').value].map(id=>{
    const p=simulateWeapon(id,...inputs);
    return [readableItem(id),format(p.natural),p.forced,format(p.naturalDps),format(p.forcedDps),format(p.total)];
  });
  metricTable(output,['Weapon','Expected natural procs','Forced procs','Natural DPS','Forced DPS','Direct proc DPS'],rows);
}
let buildVersion=0;
async function showBuilds(){
  const version=++buildVersion,role=$('buildClass').value,slots=buildSlots[role];
  const selectedActor=$('buildActor').value,selectedRoom=$('buildRoom').value,selectedWeapon=$('buildWeapon').value;
  const weapons=new Map(tierCatalog.Weapon),actors=new Set(),rooms=new Set(),groups=new Map();
  for(const a of slots[0])for(const b of slots[1])for(const c of slots[2])groups.set([a,b,c].join(' / '),{hunts:new Set(),weapons:new Set(),ms:0,damage:0,normalized:0,manaMs:0});
  await visitEvidenceIndex('hunt',null,r=>{
    if(r.source!=='Capture'||r.role!==role||!r.duration||r.lfg!==6)return;
    actors.add(r.actor);if(r.room)rooms.add(r.room);
    const item=r.weapon;
    if(!item||item==='Unknown weapon'||item.startsWith('Effect · '))return;
    weapons.set(item,weapons.get(item)||readableItem(item));
    if((selectedActor&&selectedActor!==r.actor)||(selectedRoom&&selectedRoom!==r.room)||(selectedWeapon&&selectedWeapon!==item))return;
    const effect=tierEffect(item)||item;
    if(Object.keys(r.stats?.procs||{}).some(k=>k.includes('|')&&k.split('|')[1]!==effect))return;
    const moves=(r.kit||'').split(' / '),kit=slots.map(slot=>slot.filter(m=>moves.includes(m)));
    if(kit.some(slot=>slot.length!==1))return;
    const g=groups.get(kit.flat().join(' / '));g.hunts.add(r.hunt);g.weapons.add(item);g.damage+=r.damage;g.ms+=r.duration;
    const cap=stableMana(r);if(cap>0){g.normalized+=r.damage*1e6/cap;g.manaMs+=r.duration}
  });
  if(version!==buildVersion)return;
  options($('buildActor'),list(actors).map(x=>[x,x]),'All recruits');
  options($('buildRoom'),list(rooms).map(x=>[x,roomLabel(x)]),'All rooms');
  options($('buildWeapon'),[...weapons].sort((a,b)=>a[1].localeCompare(b[1])),'All weapons');
  const total=selectedWeapon?8:8*weapons.size,measured=[...groups.values()].reduce((sum,g)=>sum+g.weapons.size,0);
  const sorted=[...groups].sort(([,a],[,b])=>(b.damage/(b.ms||1))-(a.damage/(a.ms||1)));
  const next=sorted.filter(([,g])=>!g.ms).sort(([a],[b])=>{
    const baseline=sorted[0][0].split(' / '),distance=k=>k.split(' / ').filter((v,i)=>v!==baseline[i]).length;
    return distance(a)-distance(b);
  })[0];
  $('buildNote').textContent=measured+' of '+total+' candidate weapon and kit combinations observed. DPS is weighted by time across the selected captures. '+(next?'Next kit to test: '+next[0]+'. Keep the recruit, weapon, room and Sonia’s max mana fixed.':'Use Compare builds for matched head-to-head results.');
  const root=$('buildResults');root.replaceChildren();
  metricTable(root,['Skill kit','Weapons seen','Hunts','Seconds','Credited DPS','DPS / 1M max mana'],sorted.map(([kit,g])=>[kit,g.weapons.size,g.hunts.size,format(g.ms/1000),g.ms?format(g.damage*1000/g.ms):'Untested',g.manaMs?format(g.normalized*1000/g.manaMs):'—']));
}
options($('buildClass'),Object.keys(buildSlots).map(k=>[k,k[0].toUpperCase()+k.slice(1)]));
for(const id of ['simA','simB'])options($(id),Object.keys(procModels).map(k=>[k,readableItem(k)]));
$('simB').value='destiny_spear';renderScenario();
$('procScenario').onsubmit=e=>{e.preventDefault();renderScenario()};
function refreshBuilds(){showBuilds().catch(fail)}
$('buildClass').onchange=()=>{$('buildActor').value='';$('buildRoom').value='';$('buildWeapon').value='';refreshBuilds()};
for(const id of ['buildActor','buildRoom','buildWeapon'])$(id).onchange=refreshBuilds;
$('explorer').addEventListener('toggle',()=>{if($('explorer').open)refreshBuilds()});
$('refresh').addEventListener('click',()=>{if($('explorer').open)refreshBuilds()});
