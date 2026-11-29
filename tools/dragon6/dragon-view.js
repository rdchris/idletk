const dragonPanel=document.createElement('details');
dragonPanel.id='dragonStudy';
dragonPanel.innerHTML=`<summary>Dragon 6 tournament</summary>
<p>Compare Dragon 6 recruit builds and complete lineups with Sonia. Run both party sizes on the same room mix, then switch between the top four and top ten.</p>
<form id="dragonForm"><details><summary>Gear and priority assumptions</summary>
<p>These editable values estimate legendary effects and historical target choices. Incoming damage is per landed hit. Marked and quest shares apply only to generated formations.</p>
<div id="dragonInputs" class="simInputs"></div></details>
<div class="archiveFilters"><button id="dragonRun" type="submit">Run both formats</button><button id="dragonStop" type="button" hidden>Stop</button>
<span id="dragonStatus" role="status"></span></div></form>
<div id="dragonMeters" class="dragonMeters"></div>
<div class="archiveFilters"><label>Party size<select id="dragonFormat"><option value="both">Both formats</option><option value="4">Four-person party</option><option value="9">Nine-person raid</option></select></label>
<label>Ranked results<select id="dragonRanking"><option value="recruits">Recruit finalists</option><option value="lineups">Full lineups with Sonia</option><option value="all">All tested recruit builds</option></select></label>
<label>Show<select id="dragonLimit"><option value="4">Top 4</option><option value="10">Top 10</option></select></label></div>
<div id="dragonSearchBox" hidden><label>Filter by class, skill, or weapon <input id="dragonSearch" type="search" placeholder="Mage Zibong Staff"></label></div>
<div id="dragonResults"></div><details id="dragonPriority"><summary>Four-person target priorities</summary>
<p id="dragonPolicyNote"></p><label>Four-person group<select id="dragonGroup"></select></label>
<details><summary>Test a custom four-person group</summary><form id="dragonCustom"><div id="dragonCustomSlots"></div>
<button id="dragonCustomRun" disabled>Test all 326 priorities</button><span id="dragonCustomNote" role="status"></span></form></details>
<div id="dragonPolicyResults"></div></details>
<details><summary>How the tournament scores builds</summary>
<p>Each completed Dragon 6 hunt contributes one vote. Inside a hunt, room weights follow elapsed time. Every round tests the same rooms for every surviving build. Each round doubles the number of sampled hunt segments per room and drops the lower half, stopping at ten. The final cut uses every eligible hunt-room. A build eliminated early can miss the final ten.</p>
<p>Natural room-wide and Retribution hit samples supply separate target distributions. Area skills use recorded hits per cast when available. Each score combines a recruit’s estimated credited DPS with the change in Sonia’s modeled spell and helm-proc DPS. It is a comparison score for one recruit and one shared gear setup. Whole-party DPS also depends on the other recruits.</p>
<p>Matched room, format, class, kit and weapon observations receive more weight as independent hunts accumulate. Weapon and kit components are disjoint. Observed rates are scaled to common mana. Two hunt-equivalents of formula predictions stabilize sparse measurements. Unknown effects contribute no estimate and can change the ranking. Equal scores use a stable build order at the cutoff.</p>
<p>Full lineups use every candidate fitted to all eligible rooms. Each recruit weapon family can appear once. The search retains the ten best combinations for each number of occupied slots under one shared gear set. The projected party total adds recruit DPS, Sonia’s archived credited DPS and her modeled gear change. Sonia’s other contributions are held at their historical average across lineups. If a party size borrows room data, it also borrows Sonia’s baseline.</p>
<p>Unmeasured proc estimates assume released wisps land, charge consumption is limited by swing rate, and nearby survivors can take corpse splash. Venom assumes one maintained mark. Trap damage assumes one triggered poison trap per placement. Target lifetime comes from room population and kills. Healing and defensive skills can tie on credited damage.</p>
<p>Gear uses the highest catalog upgrade per family, including Sa san+++ where available, and permits two copies of a hand item. The search skips hand pairs beaten on every priced stat. Gear deltas use the archived helm and hands, the pool multiplier below, and the change in Will for modeled leader spells. Armor, survival, set bonuses and healing do not have a general DPS conversion. Bear’s Hide healing is shown separately.</p>
<p>Priority replay compares effective single-target damage across four volleys at fixed positions. Each group tests all 326 ordered subsets of the five rules. Kills, boss damage and quest kills provide alternate outcomes. Recorded target frames provide positions and remaining HP. Legacy rooms use observed targets per activation and damage per kill with seeded HP, marks, boss flags and quest flags. Policies share the same inputs. Formation seats use the displayed recruit order. Area damage, movement and respawns are outside this short replay.</p></details>`;
plannerPanel.before(dragonPanel);
const dragonInputDefs=[
  ['will','Will outside helm and hands when unknown',0,0,10000],['poolFactor','Flat mana multiplier',1.07,.1,10],
  ['incoming','Eligible incoming hits per second',1,0,100],['incomingDamage','Mean incoming damage per hit',25000,0,1e10],
  ['curse','Fraction of incoming damage added by curses',0,0,1],['wake','Fraction of sleeps with a credited wake',.5,0,1],
  ['charmedDps','Enemy DPS before Endear’s 3× bonus',25000,0,1e10],['nonBoss','Non-boss target share',.9,0,1],
  ['marked','Marked share in legacy formations',.25,0,1],['quest','Quest target share in legacy formations',.1,0,1]
];
const dragonInputs=new Map();
for(const [key,text,value,min,max] of dragonInputDefs){
  const label=simElement($('dragonInputs'),'label',text),input=simElement(label,'input');
  Object.assign(input,{type:'number',value,min,max,step:'any',required:true});dragonInputs.set(key,input);
}
const dragonState=new Map();
let dragonWorker=null, dragonPolicyRows=[];
const dragonFmt=n=>Math.round(n).toLocaleString();
const dragonPct=n=>(100*n).toFixed(1)+'%';
const dragonPolicyName=rules=>rules.length?rules.map(k=>({boss:'Boss',highest:'Highest Vita',lowest:'Lowest Vita',marked:'Finish Marked',quest:'Quest Target'})[k]).join(' → '):'No rules';
function dragonTable(root,headers,rows){const wrap=simElement(root,'div');wrap.className='tablewrap';metricTable(wrap,headers,rows)}
function dragonDetails(root,title){const d=simElement(root,'details');simElement(d,'summary',title);return d}
function dragonBuildLabel(id){const [role,a,b,c,w]=id.split('|');return simRole(role)+' · '+simItem(w)+' · '+[a,b,c].join(' / ')}
function showDragonLineups(root,state,limit){
  if(!state.lineups){simElement(root,'p','Complete lineups appear after the recruit elimination rounds.');return}
  if(!state.lineups.length){simElement(root,'p','Too few distinct recruit weapons to fill this party.');return}
  const baseline=state.leaderDps;
  simElement(root,'p',baseline===null?'Sonia has no recorded DPS baseline for these rooms.':'Sonia’s archived baseline is '+dragonFmt(baseline)+' DPS from '+state.profile.sourceSize+'-person hunts. Expand a lineup for all skills and gear.');
  const ranked=state.lineups.slice(0,limit);
  const rows=ranked.map((r,i)=>{
    const total=baseline===null?null:baseline+r.score;
    return [i+1,'',total===null?'Unknown':dragonFmt(total*60),total===null?'Unknown':dragonFmt(total),
      dragonFmt(r.recruit),baseline===null?'Unknown':dragonFmt(baseline+r.gear.leaderDelta)];
  });
  const box=simElement(root,'div');
  dragonTable(box,['Rank','Lineup','Party DMG/min','Party DPS','Recruits DPS','Sonia DPS'],rows);
  [...box.querySelectorAll('tbody tr')].forEach((row,i)=>{
    const r=ranked[i],d=dragonDetails(row.cells[1],r.ids.map(id=>simItem(id.split('|').at(-1))).join(' / '));
    const list=simElement(d,'ul');
    for(const id of r.ids)simElement(list,'li',dragonBuildLabel(id));
    simElement(list,'li','Sonia · '+r.gear.helm+' · '+r.gear.hands.join(' + '));
  });
}
function showDragonRanks(){
  const container=$('dragonResults'),format=$('dragonFormat').value;
  const all=$('dragonRanking').value==='all';
  $('dragonSearchBox').hidden=!all;
  $('dragonLimit').parentElement.hidden=all;
  container.replaceChildren();
  if(!dragonState.size){simElement(container,'p','Run both formats to calculate rankings from the hunt archive.');return}
  for(const size of format==='both'?[4,9]:[Number(format)])showDragonFormat(simElement(container,'section'),size);
}
function showDragonFormat(root,size){
  const state=dragonState.get(size),limit=Number($('dragonLimit').value),lineups=$('dragonRanking').value==='lineups';
  if($('dragonRanking').value==='all'){showAllDragonBuilds(root,state,size);return}
  simElement(root,'h3',(size===4?'Four-person party':'Nine-person raid')+' · Top '+limit+(lineups?' lineups':' recruit builds'));
  if(!state)return;
  const p=state.profile,r=state.round;
  if(!p){simElement(root,'p',state.empty?'No eligible Dragon 6 hunts in the archive.':'Waiting for room evidence.');return}
  simElement(root,'p',p.hunts+' completed '+p.sourceSize+'-person hunts · '+p.rooms.length+' rooms · '+p.counts.weapons+' weapon families · 32 skill kits. '+
    (p.sourceSize===size?'Room and build evidence use this party format.':'Transferred encounter conditions from '+p.sourceSize+'-person hunts. This format has no matched build DPS.'));
  if(!p.gearKnown)simElement(root,'p','Historical gear slots are unknown. Gear deltas use an empty-slot baseline.');
  if(lineups)showDragonLineups(root,state,limit);
  if(r&&!lineups){
    simElement(root,'p',r.done?'Final recruit ranking':'Round '+r.round+' · current leaders');
    const best=r.best[0].score;
    const rows=r.best.slice(0,limit).map(a=>{
      const rank=r.best.findIndex(b=>Math.abs(b.score-a.score)<.01)+1;
      return [rank,simRole(a.role)+' · '+simItem(a.weapon),a.kit.join(' / '),dragonFmt(a.score),dragonFmt(60*a.score),
        dragonFmt(a.base+a.manaSlope*a.gear.mana+a.vitaSlope*a.gear.vita),(a.gear.leaderDelta>=0?'+':'')+dragonFmt(a.gear.leaderDelta),
        a.gear.helm+' · '+a.gear.hands.join(' + '),dragonPct(a.exact)+' room time matched'+(a.missing>.0001?' · weapon effect unpriced for '+dragonPct(a.missing):'')];
    });
    const bars=simElement(root,'div');bars.className='dragonLeaders';
    for(const a of r.best.slice(0,Math.min(4,limit))){
      const label=simElement(bars,'label',simRole(a.role)+' · '+simItem(a.weapon)+' · '+a.kit.join(' / '));
      const meter=simElement(label,'meter');meter.min=Math.min(0,...r.best.map(b=>b.score));meter.max=Math.max(meter.min+1,best);meter.value=a.score;
      simElement(label,'strong',dragonFmt(a.score)+' / s');
    }
    dragonTable(root,['Rank','Recruit / weapon','Skills','Score / s','Score / min','Recruit DPS','Sonia Δ DPS','Sonia’s gear','Exact build evidence'],rows);
    if(limit<r.best.length&&Math.abs(r.best[limit-1].score-r.best[limit].score)<.01){
      simElement(root,'p','A build below the display cutoff ties for rank '+rows.at(-1)[0]+'. Select Top 10 to see tied builds.');
    }
    const hist=dragonDetails(root,'Elimination rounds');
    dragonTable(hist,['Round','Tested','Advanced','Cut on a tied score'],r.steps.map(s=>[s.round,s.tested,s.kept,s.tied]));
  }
  const detail=dragonDetails(root,'Dragon 6 room mix and mobs hit');
  dragonTable(detail,['Room','Time share','Hunts','Natural targets','Linked events','Retribution targets','Linked events'],p.rooms.map(g=>[g.name,dragonPct(g.weight),g.hunts,g.targets.toFixed(1)+(g.linked?'':' (fallback)'),dragonFmt(g.linked),g.forced.toFixed(1)+(g.forcedLinked?'':' (fallback)'),dragonFmt(g.forcedLinked)]));
  if(state.gear){
    const g=state.gear,check=g.holdout;
    simElement(root,'p',check?'Latest-hunt check: training on '+check.hunts+' earlier hunts gave '+dragonPct(check.error)+' damage-weighted absolute error across '+check.compared+' recruit/room observations. The check covers recruit DPS before gear swaps.':'No independent latest-hunt accuracy check is available for this format.');
    const gear=dragonDetails(root,'All helms and hand items · '+dragonFmt(g.count)+' gear sets per build');
    dragonTable(gear,['Helm','Mana','Vita','Will','Legendary effect','Proc DPS','Potential healing / s'],g.helms.map(h=>[h.name,h.mana,h.vita,h.will,h.effect||'—',h.effect?dragonFmt(h.dps)+(h.measured?' observed':' estimated'):'—',h.healing?dragonFmt(h.healing):'—']));
    dragonTable(gear,['Hand item','Mana','Vita','Will','Healing stat'],g.hands.map(h=>[h.name,h.mana,h.vita,h.will,h.healing]));
  }
}
function showAllDragonBuilds(root,state,size){
  simElement(root,'h3',(size===4?'Four-person party':'Nine-person raid')+' · all tested builds');
  if(!state?.builds){simElement(root,'p',state?.empty?'No eligible Dragon 6 hunts.':'Waiting for full-room scoring.');return}
  const words=$('dragonSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches=state.builds.filter(row=>words.every(w=>row.search.includes(w)));
  const pageSize=50,pages=Math.max(1,Math.ceil(matches.length/pageSize));
  state.page=Math.max(0,Math.min(state.page||0,pages-1));
  const start=state.page*pageSize;
  simElement(root,'p',dragonFmt(matches.length)+' of '+dragonFmt(state.builds.length)+' builds match. All builds are scored on the complete room mix. Evidence comes from '+state.profile.hunts+' '+state.profile.sourceSize+'-person hunts.');
  const headers=['Full-room rank','Class','Weapon','Skill 1','Skill 2','Skill 3','Score / s','Score / min','Recruit DPS','Sonia gear DPS change','Sonia helm','Hand 1','Hand 2','Exact build evidence (% room time)','Unpriced weapon effect (% room time)'];
  const values=({a,rank})=>[rank,simRole(a.role),simItem(a.weapon),...a.kit,Math.round(a.score),Math.round(60*a.score),
    Math.round(a.base+a.manaSlope*a.gear.mana+a.vitaSlope*a.gear.vita),Math.round(a.gear.leaderDelta),a.gear.helm,...a.gear.hands,+(100*a.exact).toFixed(2),+(100*a.missing).toFixed(2)];
  const controls=simElement(root,'div');controls.className='archiveFilters';
  for(const [title,delta] of [['Previous',-1],['Next',1]]){
    const button=simElement(controls,'button',title);button.type='button';
    button.disabled=state.page+delta<0||state.page+delta>=pages;
    button.onclick=()=>{state.page+=delta;showDragonRanks()};
  }
  simElement(controls,'span','Page '+(state.page+1)+' of '+pages);
  const download=simElement(controls,'button','Download matching builds (CSV)');download.type='button';download.disabled=!matches.length;
  download.onclick=()=>{
    const lines=[headers,...matches.map(values)].map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(','));
    const url=URL.createObjectURL(new Blob(['\uFEFF',lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='Dragon6-'+size+'-person-builds.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  dragonTable(root,headers,matches.slice(start,start+pageSize).map(values));
}
function showDragonPolicies(){
  const root=$('dragonPolicyResults'),v=dragonPolicyRows[Number($('dragonGroup').value)];
  root.replaceChildren();if(!v)return;
  simElement(root,'p',v.group.ids.map(dragonBuildLabel).join(' • '));
  const lineup=v.group.lineup;
  simElement(root,'p','Shared gear: '+lineup.gear.helm+' · '+lineup.gear.hands.join(' + ')+'. Three recruits plus Sonia’s gear change score '+dragonFmt(lineup.score)+' / s.');
  const best=v.scores[0],baseline=v.scores.find(s=>!s.rules.length),tied=v.scores.filter(s=>Math.abs(s.damage-best.damage)<.01).length;
  simElement(root,'p',tied+' of 326 settings tie for highest damage. Best gain over no rules is '+dragonFmt(best.damage-baseline.damage)+' effective damage per volley.');
  const table=(parent,scores)=>dragonTable(parent,['Rule order','Damage / volley','Kills / volley','Boss damage / volley','Quest kills / volley'],scores.map(s=>[dragonPolicyName(s.rules),dragonFmt(s.damage),s.kills.toFixed(2),dragonFmt(s.bossDamage),s.questKills.toFixed(2)]));
  table(root,v.scores.slice(0,5));table(dragonDetails(root,'All 326 settings'),v.scores);
}
function finishDragonRun(message){
  if(dragonWorker){dragonWorker.onmessage=null;dragonWorker.onerror=null;dragonWorker.terminate();dragonWorker=null;}
  $('dragonRun').disabled=false;$('dragonStop').hidden=true;$('dragonStatus').textContent=message;
  $('dragonCustomRun').disabled=!$('dragonCustomSlots').children.length;
}
function initDragonCustom(builds,defaults){
  const root=$('dragonCustomSlots');
  if(root.children.length||!defaults?.length)return;
  const roles=[...new Set(builds.map(r=>r.a.role))];
  const weapons=[...new Set(builds.map(r=>r.a.weapon))].sort((a,b)=>simItem(a).localeCompare(simItem(b)));
  for(const [i,id] of defaults.entries()){
    const [initial,...parts]=id.split('|'),weapon=parts.pop();
    const row=simElement(root,'fieldset');row.className='archiveFilters';simElement(row,'legend','Recruit '+(i+1));
    function select(title){const label=simElement(row,'label',title);return simElement(label,'select')}
    const role=select('Class'),kit=select('Skills'),item=select('Weapon');
    for(const k of roles)role.add(new Option(simRole(k),k));
    for(const w of weapons)item.add(new Option(simItem(w),w));
    role.value=initial;item.value=weapon;
    role.onchange=()=>{
      const kits=new Set(builds.filter(r=>r.a.role===role.value).map(r=>r.a.kit.join('|')));
      kit.replaceChildren(...[...kits].sort().map(k=>new Option(k.split('|').join(' / '),k)));
    };
    role.onchange();kit.value=parts.join('|');
  }
}
function startDragonRun(custom){
  if(dragonWorker||!$('dragonForm').reportValidity())return;
  const options=Object.fromEntries([...dragonInputs].map(([k,el])=>[k,el.valueAsNumber]));
  if(custom)options.planner=custom;
  $('dragonCustomRun').disabled=true;
  dragonState.clear();dragonPolicyRows=[];$('dragonGroup').replaceChildren();$('dragonPolicyResults').replaceChildren();$('dragonPolicyNote').textContent='';$('dragonMeters').replaceChildren();
  for(const size of [4,9]){
    const label=simElement($('dragonMeters'),'label',size+'-person '),status=simElement(label,'span','waiting'),bar=simElement(label,'progress');
    bar.max=1;bar.value=0;bar.setAttribute('aria-label',size+'-person elimination progress');dragonState.set(size,{status,bar});
  }
  showDragonRanks();$('dragonRun').disabled=true;$('dragonStop').hidden=false;$('dragonStatus').textContent='Reading the hunt archive…';
  const worker=dragonWorker=new Worker('dragon-worker.js');
  worker.onerror=e=>{e.preventDefault();if(dragonWorker===worker)finishDragonRun('Tournament stopped. '+e.message)};
  worker.onmessage=({data:m})=>{
    if(dragonWorker!==worker)return;
    const state=dragonState.get(m.size);
    switch(m.type){
    case 'reading':$('dragonStatus').textContent='Read '+dragonFmt(m.rows)+' archive rows…';return;
    case 'profile':state.profile=m;$('dragonStatus').textContent='Testing '+m.size+'-person builds…';break;
    case 'empty':state.empty=true;state.status.textContent='no Dragon 6 data';break;
    case 'round':state.round=m;state.bar.max=Math.max(1,Math.ceil(Math.log2(m.initial/10)));state.bar.value=m.round;
      state.status.textContent='round '+m.round+' · '+m.steps.at(-1).kept+' left · best '+dragonFmt(m.best[0].score)+' / s';break;
    case 'gear':state.gear=m;break;
    case 'builds':{
      let rank=0,previous=-Infinity;
      state.builds=m.builds.map((a,i)=>{
        if(Math.abs(previous-a.score)>=.01){rank=i+1;previous=a.score}
        return {a,rank,search:[a.role,simItem(a.weapon),...a.kit].join(' ').toLowerCase()};
      });break;
    }
    case 'lineups':state.lineups=m.lineups;state.leaderDps=m.leaderDps;
      if(m.size===4)initDragonCustom(state.builds,m.lineups[0]?.ids);break;
    case 'priorities':$('dragonPolicyNote').textContent='All 326 settings for each top party, recorded lineup, and finalist group. '+dragonPct(m.observedShare)+' of the room mix uses recorded target formations. '+dragonPct(m.knownQuestShare)+' has verified quest flags. Remaining formations or flags use estimates.';return;
    case 'policy':dragonPolicyRows[m.index]=m;
      $('dragonGroup').add(new Option((m.index+1)+'. '+m.group.ids.map(id=>simItem(id.split('|').at(-1))).join(' / ')+' · '+m.group.sources.join(', '),m.index));
      if(custom&&m.group.ids.join('~')===custom.slice().sort().join('~'))$('dragonGroup').value=m.index;
      if(!m.index||String(m.index)===$('dragonGroup').value)showDragonPolicies();
      $('dragonStatus').textContent='Tested priorities for '+(m.index+1)+' of '+m.count+' four-person groups.';return;
    case 'done':finishDragonRun('Tournament complete.');return;
    case 'error':finishDragonRun('Tournament stopped. '+m.message);return;
    }
    if($('dragonFormat').value==='both'||Number($('dragonFormat').value)===m.size)showDragonRanks();
  };
  worker.postMessage({...options,fullField:true});
}
$('dragonForm').onsubmit=e=>{e.preventDefault();startDragonRun()};
$('dragonStop').onclick=()=>finishDragonRun('Stopped. The last completed round is shown.');
for(const id of ['dragonFormat','dragonRanking','dragonLimit'])$(id).onchange=showDragonRanks;
$('dragonGroup').onchange=showDragonPolicies;
$('dragonCustom').onsubmit=e=>{
  e.preventDefault();
  const slots=[...$('dragonCustomSlots').children].map(el=>[...el.querySelectorAll('select')].map(s=>s.value));
  if(new Set(slots.map(s=>s[2])).size!==3){$('dragonCustomNote').textContent=' Choose different weapon families for the three recruits.';return}
  $('dragonCustomNote').textContent='';startDragonRun(slots.map(s=>s.join('|')));
};
$('dragonSearch').oninput=()=>{for(const s of dragonState.values())s.page=0;showDragonRanks()};
showDragonRanks();
