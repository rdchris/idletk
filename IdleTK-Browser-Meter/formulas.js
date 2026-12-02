// Rank-six Looking for Group recruit kit. Direct-hit coefficients precede target defenses.
const kitBase='B = effective poet mana × Will multiplier × Hone × Omen × art amplification × Empower × Encore × target Awe × active recruit Ascent. LFG rank 6 supplies 1.00×. Will multiplier = 1 + (max(0, Will) + 1) × 0.005. Effective mana = max(max mana, 3.33 × class-level base mana) × Valor; clan hunts/raids also floor it at half max vita.';
const direct=(coeff,note)=>'Per target: max(1, target defenses applied to max(1, floor('+coeff+' × B))). '+note+'\n'+kitBase;
const kits={
 'Hellfire':direct('0.30','One target; 10s base cooldown.'),
 'Inferno':direct('0.255','35% chance for all eligible targets within 9 tiles, otherwise one; 15s.'),
 'Hailstorm':direct('0.465','Two nearest within 9 tiles, or all eligible on a 25% roll; 12s.'),
 'Volcanic Blast':direct('0.285','Target and its four cardinal neighbors; 10s.'),
 'Ju Jak Ascent':'Eligible skill and swing damage × 1.65 for 7s every 24s. Adds no separate damage event.',
 'Frostbite':'Non-boss tick every 1.5s for up to 20s: min(ceil(0.04 × target max vita), max(1, floor(0.05625 × B))). Also applies 30% miss chance. Shares the venom channel.\n'+kitBase,
 'Whirlwind':direct('0.3375','Adjacent 3×3 area; 11s.'),
 'Push':direct('0.525','All eligible targets within 6 tiles; 20s.'),
 'Berserk':'Eligible swings × 1.50 for 6s every 16s.',
 'Rage':'Swing stages × 1.07 / 1.14 / 1.21 / 1.28. Gains a stage per 30s activation; decays after 20s without swinging.',
 'Taunt':'No direct damage. Up to three non-boss targets for 4s; 9s cooldown.',
 'Flank':'Side swing × 1.20.','Backstab':'Rear swing × 1.20.',
 'Invincibility':'No direct damage. Under 50% vita, grants 4s immunity; 20s cooldown.',
 'Sanctuary':'No direct damage. Armor-sharing multiplier × 1.15.',
 'Ambush':direct('0.675','0.3375 × 2; one damaging strike per 14s.'),
 'Lethal Strike':direct('0.5625','50% chance at rank 6 for a separate 0.15 × B strike on each other eligible enemy within 6 tiles; 14s.'),
 'Desperate Attack':direct('0.825','Only excess killing damage spills to the next enemy and passes through its defenses; 18s.'),
 'Invisible':'Eligible swings × 2 for 5s every 18s.',
 'Venom Blade':'For 6s, swings mark targets for 10s. Rank-six tick every 1.5s: min(ceil(target max vita), max(1, floor(0.135 × B))). Shared venom rules apply.\n'+kitBase,
 'Drain Room':direct('0.0975','Multiply the coefficient by 1.5 on venom-marked targets. Heals from summed damage; 15s.'),
 'Set Trap':'Six poison traps plus five lower-rank traps per placement. Poison tick = min(ceil(0.022 × target max vita), floor(0.12 × poet max mana)) for a positive mana pool; 1.5s ticks for 10s.',
 'Son-Kal':direct('1.315','One adjacent enemy; 8s.'),
 'Tornado':direct('0.435','55% chance for all eligible enemies within 7 tiles, otherwise one; 12s.'),
 'Requiem':direct('0.60','Delayed 1.5s. Sleep can multiply the next qualifying hit by 1.30; 10s cooldown.'),
 'Awe':'Successfully frozen non-boss targets take × 1.30 on eligible attacks for 8s; 40s cooldown.',
 'Heal':'Healing = ceil(0.06 × recipient max vita) at rank 6, bounded by missing vita.',
 'Sea Breeze':'Healing per injured member = ceil(0.12 × recipient max vita) at rank 6, bounded by missing vita.',
 'Retribution':'Poet charge before target defenses = ceil(0.34 × poet max mana × Will multiplier × Hone × Omen × art amplification). Remaining charges depend on Retribution rank.',
 'Swing modifier':'Additional damage = max(1, floor(base swing damage × (combined active swing multipliers − 1))) when the target survives the base hit.'
};
function formula(label,meta={},type='skill',side='Outgoing'){
  if(label.startsWith('Weapon support · '))return 'Estimated extra credited damage from this character’s item effect. The meter compares the same hit with and without the tracked effect and transfers the difference. Overlapping points go to the earliest still-active application.';
  if(label.startsWith('Skill support · '))return 'Measured added damage credited to the caster of '+label.slice(15)+'.';
  const id=label.replace(/^(?:Weapon · |proc:)/,'');
  const w=weaponData[id];
  if(type==='weapon'||label.startsWith('Weapon · ')||label.startsWith('proc:')){
    if(!w)return meta.passive||'No verified proc formula for this item.';
    const standard=id==='flameblade'||id==='zibong_staff';
    const exact=standard?'Proc helper = max(1, defense-adjusted floor(max mana × '+(id==='flameblade'?'1.00':'0.50')+' × spell modifiers), non-boss floor). Non-boss floor = ceil('+Number((w.floorPct*100).toFixed(2))+'% × target max vita); bosses omit this floor.':'';
    return [w.label,w.summary,exact,w.chance!=null?'Trigger chance '+Number((w.chance*100).toFixed(2))+'% · base rest '+(w.icdMs||0)/1000+'s.':''].filter(Boolean).join('\n');
  }
  if(side==='Outgoing'&&Object.hasOwn(kits,label))return kits[label];
  if(label==='Venom tick · shared source')return 'Tick = min(ceil(target max vita × active venom percentage × tick multiplier), active positive cap). Frostbite and Venom Blade can share this channel.';
  if(label==='Basic swing')return 'Primary recruit swing credited by the client after target defenses.';
  if(label==='Inspire chorus')return 'Secondary recruit swing against an adjacent foe during Inspire.';
  if(label==='Ultimate Tornado')return 'Rank-six Poet Tornado with the ultimate cave multiplier applied before defenses.';
  if(label==='Swing / on-hit')return 'Includes base swings and on-hit effects. At LFG 6 the mana-based swing starts at effective mana × 0.12478125 × spell modifiers × gear/training, before defenses. Secondary effects may use other formulas.';
  if(label==='healers_revenge_poet')return 'Before defenses: max(1, ceil(revenge bank × max mana × spell modifiers × rank coefficient)). Coefficients for ranks 1–6: 2.5, 3, 3.5, 4, 4.5, 5.';
  if(label==='retribution_poet')return kits.Retribution;
  if(label==='Cleave'||label==='Radiance')return meta.passive|| (label==='Radiance'?'Damage before defenses = floor(effective healing × equipped radiance multiplier).':'Damage before defenses = floor(base swing hit × equipped cleave or zap multiplier).');
  return meta.spells?.[id]||'The client credits this source without a verified individual damage formula.';
}
function showFormula(title,body,x,y){
    const tip=document.getElementById('formulaTip');tip.replaceChildren();
    const heading=document.createElement('strong');heading.textContent=title;tip.append(heading,document.createTextNode(body));
    tip.hidden=false;tip.style.left=Math.max(4,Math.min(x+12,innerWidth-tip.offsetWidth-6))+'px';
    tip.style.top=Math.max(4,Math.min(y+14,innerHeight-tip.offsetHeight-6))+'px';
  }
function bindFormula(element,title,body){
  element.setAttribute('aria-description',body);element.classList.add?.('has-formula');
  element.onpointerenter=e=>showFormula(title,body,e.clientX,e.clientY);
  element.onfocus=()=>{const r=element.getBoundingClientRect();showFormula(title,body,r.left,r.bottom)};
  element.onpointerleave=element.onblur=hideFormula;
}
function hideFormula(){document.getElementById('formulaTip').hidden=true}

document.addEventListener?.('pointermove',e=>{
  if(!e.target.closest?.('.has-formula,#skillPie,#partyPie'))hideFormula();
});
document.addEventListener?.('keydown',e=>{if(e.key==='Escape')hideFormula()});
