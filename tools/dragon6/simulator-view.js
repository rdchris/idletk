// Static extension markup. Player names and archive values are rendered with textContent.
const plannerPanel=document.createElement('section');
plannerPanel.id='huntSimPlanner';
plannerPanel.innerHTML=`<form id="huntSimForm">
<div class="archiveFilters"><label>Party format<select id="huntSimSize"><option value="4">Four-person party</option><option value="2">Single recruit with Sonia</option><option value="9">Nine-person raid</option><option value="10">Clan · Sonia + nine</option></select></label><label>Benchmark<select id="huntSimRecord"><option value="">Custom scenario</option></select></label></div>
<label class="simSetupPicker" hidden>Recorded loadout<select id="huntSimLoadout"></select></label>
<div id="huntSimSummary" class="simBenchmark"></div>
<details><summary>Encounter assumptions</summary><div class="simInputs" id="huntSimInputs"></div></details>
<details><summary>Choose classes, weapons and skills</summary><div class="archiveFilters"><button type="button" id="huntSimUse" disabled>Lock recorded recruits</button><button type="button" id="huntSimClear">Unlock all slots</button></div><div id="huntSimSlots"></div></details>
<div class="archiveFilters"><button type="submit">Run simulation</button><span id="huntSimStatus" role="status"></span></div>
</form><div id="huntSimOutput"></div>
<details><summary>What the estimates include</summary><p>The search tries every legal assignment of the modeled weapon families and all 32 rank-six three-skill kits. Recruit families must be distinct. Sonia can share a recruit’s weapon. Lock slots to test a specific party, or keep eight members fixed when testing the last raid recruit. Equivalent scores use the first matching kit.</p>
<p>Scores include direct skill hits, base swings, eligible swing buffs, and expected natural and forced weapon damage. Natural rolls use a regular event interval and the weapon’s chance and rest. Retribution resets the rest and hits the forced target count once. Enter zero for its interval to switch it off. Skill cooldowns and buff coverage use sustained averages. The damage multipliers stand in for defenses and amplification. All recruits share the entered swing baseline and assumed weapon pools.</p>
<p>Where available the benchmark supplies time-weighted leader pools, swing rate and DPS, observed successful Retribution cadence, mean targets per linked activation, and per-hit damage multipliers from direct Mage spells and ordinary White Moon Axe hits. Inferno hit counts estimate nearby targets. Volcanic Blast hit counts estimate cardinal occupancy when available, otherwise the scenario assumes only the primary target. Mage casts estimate direct skill frequency. Other values remain editable. Rank six, sustained contact and an inactive class-level mana floor are assumed. The raid skill mana floor is half of max vita.</p>
<p>Support transfers, enemy HP floors, poison, trap triggers, killing blows, boss bleed, ally buffs, healing, crowd control, gear stat differences and time lost moving or casting can change the winner. Charge chains, Zibong Blade wisps, Baekho’s Fang corpse slams and other complex weapons still need a validated damage model. Select any catalog weapon to see its modeled components. Automatic weapon selection ranks families with a direct model. Recorded weapon DPS is shown separately for matching class, kit, party size and maximum mana, and the benchmark cave when selected. An observed benchmark counts completed captures of at least one minute in one known cave and one party size. Any Tiger Palace segment excludes the hunt.</p></details>`;
$('simulator').insertBefore(plannerPanel,$('simulator').querySelector('.simTools')?.nextSibling||null);
const simNum=n=>Math.round(n).toLocaleString();
const simRate=n=>Number.isFinite(n)?simNum(n)+' DPS':'Unknown';
const simRole=role=>role.charAt(0).toUpperCase()+role.slice(1);
const simFieldLabels={mana:'Sonia max mana',vita:'Sonia max vita',targets:'Natural room targets',
  forcedTargets:'Retribution targets',nearby:'Targets in skill range',cardinal:'Target plus occupied cardinal tiles',castRate:'Direct skill cast rate × base',swings:'Eligible rolls per second',
  swingDps:'Base swing DPS per recruit',forceSec:'Retribution interval (s, 0 = off)',seconds:'Simulation duration (s)',
  skillScale:'Skill damage multiplier',weaponScale:'Weapon damage multiplier'};
const simBounds={mana:[1,1e12],vita:[1,1e12],targets:[0,100],forcedTargets:[0,100],nearby:[0,100],cardinal:[1,5],castRate:[.01,10],
  swings:[.1,20],swingDps:[0,1e10],forceSec:[0,3600],seconds:[1,3600],skillScale:[.001,100],weaponScale:[.001,100]};
let simulatorBests=[],simulatorVersion=0,simulatorLoaded=false;
function simElement(parent,tag,text){
  const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;
}
function simSelect(parent,label,items){
  const field=simElement(parent,'label',label),select=simElement(field,'select');
  select.setAttribute('aria-label',label);select.replaceChildren(...items.map(([v,l])=>new Option(l,v)));return select;
}
const simFields=new Map();
for(const [key,label] of Object.entries(simFieldLabels)){
  const field=simElement($('huntSimInputs'),'label',label),input=simElement(field,'input');
  input.type='number';input.step='any';[input.min,input.max]=simBounds[key];input.required=true;
  input.value=huntSimDefaults[key];simFields.set(key,input);
}
const simItemNames=new Map(tierCatalog.Weapon);
function simItem(id){
  const forge=id.match(/_(p+)$/i),suffix=forge?'+'.repeat(forge[1].length):'';
  const base=forge?id.slice(0,-forge[0].length):id;
  const prefix=base.match(/^(?:(?:il|ee|sam|sa)_san_|enchanted_)+/i)?.[0]||'';
  return (prefix?readableItem(prefix).trim()+' ':'')+(simItemNames.get(base.slice(prefix.length))||readableItem(base.slice(prefix.length)))+suffix;
}
const simWeapons=new Set([...simItemNames.keys(),...Object.keys(huntWeaponModels)].map(tierFamily));
let simSlots=[];
function selectedSimRecord(){return simulatorBests.find(record=>record.id===$('huntSimRecord').value)}
function currentSimLoadout(){return selectedSimRecord()?.loadouts[Number($('huntSimLoadout').value)||0]}
function markSimulationDirty(){
  $('huntSimOutput').replaceChildren();$('huntSimStatus').textContent='Run the simulation to rank this setup.';
}
function createSimSlots(useRecord=false){
  const root=$('huntSimSlots');root.replaceChildren();simSlots=[];
  for(let i=0;i<Number($('huntSimSize').value)-1;i++){
    const m=currentSimLoadout()?.members[i],box=simElement(root,'div');box.className='simSlot';
    simElement(box,'strong',m?.actor||'Recruit '+(i+1));
    const role=simSelect(box,'Class',[['','Any class'],...Object.keys(buildSlots).map(k=>[k,simRole(k)])]);
    const weapon=simSelect(box,'Weapon',[['','Any modeled weapon'],...[...simWeapons].sort((a,b)=>simItem(a).localeCompare(simItem(b))).map(k=>[k,simItem(k)])]);
    if(useRecord&&m){role.value=m.role;if(!simWeapons.has(m.weapon))weapon.add(new Option(simItem(m.item)+' (unpriced)',m.weapon));weapon.value=m.weapon}
    const skills=simElement(box,'div');skills.className='simSlotSkills';
    const slot={role,weapon,skills:[]};simSlots.push(slot);
    function makeSkills(selected){
      skills.replaceChildren();slot.skills=[];
      if(!role.value)return;
      buildSlots[role.value].forEach((choices,j)=>{
        const s=simSelect(skills,'Skill '+(j+1),[['','Optimize'],...choices.map(v=>[v,v])]);
        if(selected)s.value=selected[j];slot.skills.push(s);
      });
    }
    role.onchange=()=>makeSkills();makeSkills(useRecord?m?.kit:null);
  }
  markSimulationDirty();
}
function selectSimRecord(){
  const setups=selectedSimRecord()?.loadouts||[];
  $('huntSimLoadout').replaceChildren(...setups.map((s,i)=>new Option(simItem(s.item)+' · '+comparisonDuration(s.ms)+' · '+s.members.map(m=>m.actor).join(', '),String(i))));
  $('huntSimLoadout').parentElement.hidden=!setups.length;
  applySimRecord();
}
function applySimRecord(){
  const record=selectedSimRecord(),sample=currentSimLoadout(),root=$('huntSimSummary');root.replaceChildren();
  const calibrated=sample?.conditions||{};
  for(const [key,input] of simFields){
    const v=calibrated[key]??huntSimDefaults[key];
    input.value=Math.min(simBounds[key][1],Math.max(simBounds[key][0],v));
  }
  if(record){
    simElement(root,'strong',record.cave+' record · '+simRate(record.dps));
    simElement(root,'span',new Date(record.date).toLocaleString()+' · '+comparisonDuration(record.ms)+' · '+record.size+' members · Sentry time '+formatSentryPercent(record.sentryPct));
    const casts=simElement(root,'button','Inspect benchmark buff casts');
    casts.type='button';casts.onclick=()=>openSimulatorHunt(record.id);
    if(sample){
      simElement(root,'p','Selected loadout covered '+comparisonDuration(sample.ms)+' ('+(100*sample.ms/record.ms).toFixed(1)+'%) at '+simRate(sample.dps)+'. '+sample.leader+' held '+simItem(sample.item)+'.');
      metricTable(root,['Recruit','Class and selected skills','Weapon','Observed total DPS'],sample.members.map(m=>[m.actor,simRole(m.role)+' · '+(m.kit?.join(' / ')||'Incomplete kit'),simItem(m.item),simNum(m.dps)]));
      simElement(root,'p','Scenario inputs estimated from this loadout: '+(Object.keys(calibrated).map(k=>simFieldLabels[k]).join(', ')||'none')+'. Other inputs use the editable defaults.');
    }else simElement(root,'p','This record lacks a fully identified rank-six lineup lasting at least one minute. You can still simulate custom recruits.');
  }else simElement(root,'p','Custom scenario. Enter the encounter and choose any recruit slots to lock.');
  $('huntSimUse').disabled=!sample;createSimSlots();
}
function simRecordOptions(){
  const select=$('huntSimRecord'),prior=select.value;
  const rows=simulatorBests.filter(r=>r.size===Number($('huntSimSize').value));
  select.replaceChildren(...rows.map(r=>new Option(r.cave+' · '+simRate(r.dps),r.id)),new Option('Custom scenario',''));
  if(prior&&rows.some(r=>r.id===prior))select.value=prior;
  selectSimRecord();
}
async function loadHuntSimulator(){
  const token=++simulatorVersion;$('huntSimStatus').textContent='Reading completed hunts…';
  try{
    const evidence=new Map(),weapons=new Set();
    const records=await bestSimulationRecords(evidence,weapons);if(token!==simulatorVersion)return;
    simWeaponEvidence.clear();for(const [key,value] of evidence)simWeaponEvidence.set(key,value);
    for(const weapon of weapons)simWeapons.add(weapon);
    simulatorBests=records;simulatorLoaded=true;simRecordOptions();runHuntSimulation();
  }catch(err){if(token===simulatorVersion)$('huntSimStatus').textContent='Could not read the hunt archive. '+err.message}
}
function runHuntSimulation(saveForecast=false){
  if(!$('huntSimForm').reportValidity())return;
  const settings=Object.fromEntries([...simFields].map(([k,el])=>[k,el.valueAsNumber]));
  const size=Number($('huntSimSize').value);
  const slots=simSlots.map(s=>({role:s.role.value,weapon:s.weapon.value,kit:s.skills.map(el=>el.value)}));
  const weapons=[...Object.keys(huntWeaponModels),...slots.map(s=>s.weapon).filter(Boolean)];
  const catalog=huntSimCatalog(settings,size,weapons);
  const result=optimizeHunt(catalog,slots),root=$('huntSimOutput');
  root.replaceChildren();
  if(!result){$('huntSimStatus').textContent='No legal lineup fits these locks. Each recruit needs a different weapon family.';return}
  $('huntSimStatus').textContent=catalog.length+' class, weapon and skill combinations scored across '+slots.length+' slots.';
  simElement(root,'h3','Highest modeled recruit lineup');
  simElement(root,'p',simRate(result.score)+' · '+simNum(result.score*60)+' damage per minute across recruits. Sonia’s output and unpriced effects are excluded.');
  const wrap=simElement(root,'div');wrap.className='tablewrap';
  metricTable(wrap,['Slot','Class and skills','Weapon','Modeled DPS','Natural proc DPS','Retribution proc DPS','Skill DPS','Swing DPS'],
    result.members.map((row,i)=>[i+1,simRole(row.role)+' · '+row.kit.join(' / '),simItem(row.weapon),...[row.total,row.natural,row.forced,row.skill,row.swing].map(v=>v==null?'Unpriced':simNum(v))]));
  const partial=result.members.filter(r=>r.partial);
  if(partial.length)simElement(root,'p','Partial projection for '+partial.map(r=>simItem(r.weapon)).join(', ')+'. The estimate covers modeled skills and swings. Weapon effects have no validated coefficient.');
  const evidenceRows=[];
  for(const row of result.members){
    const sample=simWeaponEvidence.get(simEvidenceKey(row.role,row.weapon,row.kit,settings.mana,size,selectedSimRecord()?.cave||''));
    if(sample)evidenceRows.push([simItem(row.weapon),simRole(row.role),row.kit.join(' / '),sample.hunts,simNum(sample.direct*1000/sample.ms),simNum(sample.support*1000/sample.ms)]);
  }
  if(evidenceRows.length){const evidence=simElement(root,'div');evidence.className='tablewrap';metricTable(evidence,['Recorded weapon','Class','Kit','Matched hunts','Observed weapon DPS','Observed weapon support DPS'],evidenceRows)}
  if(saveForecast){const notice=simElement(root,'p','Saving this forecast…');saveSimForecast(settings,size,selectedSimRecord()?.cave||'',result.members).then(()=>notice.textContent='Forecast saved for a future matching hunt.',()=>notice.textContent='Forecast could not be saved on this device.');}
  const sample=currentSimLoadout();if(!sample)return;
  simElement(root,'h3','One change to test against the record');
  simElement(root,'p','These trials keep the other recorded recruits fixed. Gains compare modeled direct DPS on both sides. The outgoing weapon’s measured support shows how much credit could move or disappear. Break-even is the share of that benefit the party must retain for the projected direct gain to pay off.');
  const trials=huntSwapTrials(catalog,sample.members);
  // Show one example per distinct change. Defensive or healing choices can tie.
  const seen=new Set(),shown=trials.filter(t=>{
    const key=[t.actor,t.kind,t.after.role,t.after.weapon,t.gain.toFixed(2)].join('|');
    if(seen.has(key))return false;seen.add(key);return true;
  }).slice(0,8);
  if(!shown.length){simElement(root,'p','No priced single change improved direct DPS under these settings.');return}
  const table=simElement(root,'div');table.className='tablewrap';
  metricTable(table,['Recruit','Change','Trial build','Direct gain (DPS)','Outgoing weapon support (DPS)','Support to retain'],shown.map(t=>[t.actor,t.kind,
    simRole(t.after.role)+' · '+simItem(t.after.weapon)+' · '+t.after.kit.join(' / '),'+'+simNum(t.gain),Number.isFinite(t.support)?simNum(t.support):'Unknown',t.kind!=='Weapon'?'Same weapon':t.support===null?'Unknown':Math.ceil(100*Math.max(0,1-t.gain/(t.support||1)))+'%']));
}
$('huntSimForm').onsubmit=e=>{e.preventDefault();runHuntSimulation(true)};
$('huntSimForm').addEventListener('input',markSimulationDirty);
$('huntSimSize').onchange=simRecordOptions;$('huntSimRecord').onchange=selectSimRecord;$('huntSimLoadout').onchange=applySimRecord;
$('huntSimUse').onclick=()=>createSimSlots(true);$('huntSimClear').onclick=()=>createSimSlots();
function simulatorVisible(){
  const page=$('simulator');return !page.hidden&&(page.tagName!=='DETAILS'||page.open);
}
function openSimPlanner(){if(simulatorVisible()&&!simulatorLoaded)loadHuntSimulator()}
$('simulator').addEventListener('toggle',openSimPlanner);
new MutationObserver(openSimPlanner).observe($('simulator'),{attributes:true,attributeFilter:['hidden']});
$('refresh').addEventListener('click',()=>{if(simulatorVisible())loadHuntSimulator()});
createSimSlots();
