const wayfareId='wayfare_poet';

function wayfareSetting(row){
  if(row.actor?.toLowerCase()!=='sonia'||!row.control)return null;
  let control;
  try{control=JSON.parse(row.control)}catch{return null}
  if(!Array.isArray(control)||control.length!==3||!control.every(Array.isArray))return null;
  const auto=control[1].find(entry=>entry?.[0]===wayfareId);
  return {auto,control:[control[0],control[1].filter(entry=>entry?.[0]!==wayfareId),control[2]]};
}

function wayfareLabel({auto}){
  return auto?'Autocast on'+(auto[2]?' · spell rank '+auto[2]:''):'Autocast off';
}

function addWayfareSample(rooms,row){
  if(!row.hunt||!row.segment||!row.room||!(row.duration>0)||isPalaceRun(row))return;
  const setting=wayfareSetting(row),cap=stableMana(row),casts=row.stats?.wayfare;
  if(!setting||!(cap>0)||!casts||!row.heldControl)return;
  const xp=charmFreeXp(row);
  if(xp===null)return;
  let held;
  try{held=JSON.parse(row.heldControl)}catch{return}
  if(!Array.isArray(held)||held.length!==6||!Array.isArray(held[5]))return;
  held[5]=held[5].filter(entry=>entry?.[0]!==wayfareId);
  const key=JSON.stringify([row.room,row.cave,row.size,cap,row.lfg,row.maxVita,setting.control,held]);
  const condition=rooms.get(key)||{room:row.room,cave:row.cave,name:row.roomName,size:row.size,off:new Map(),on:new Map()};
  rooms.set(key,condition);
  let mode=condition.off;
  if(setting.auto){
    const rank=JSON.stringify(setting.auto.slice(1));
    if(!condition.on.has(rank))condition.on.set(rank,new Map());
    mode=condition.on.get(rank);
  }
  const sample=mode.get(row.hunt)||{hunt:row.hunt,start:row.started||row.date||0,ms:0,xp:0,manual:0,auto:0,spellRank:setting.auto?.[2]};
  mode.set(row.hunt,sample);
  sample.ms+=row.duration;sample.xp+=xp;sample.manual+=casts.manual;sample.auto+=casts.auto;
}

function compareWayfare(rooms,closedHunts){
  const best=new Map();
  function eligible(samples){
    return [...samples.values()].filter(s=>closedHunts.has(s.hunt)&&s.ms>=60000&&s.manual===0);
  }
  // Require distinct hunts, and compare each autocast rank and spell rank separately.
  for(const condition of rooms.values()){
    const off=eligible(condition.off).filter(s=>s.auto===0);
    for(const samples of condition.on.values()){
      const on=eligible(samples);
      const rate=s=>({...s,dps:s.xp*3600000/s.ms});
      const gain=pairedHunts(on.map(rate),off.map(rate));
      const loss=pairedHunts(off.map(rate),on.map(rate));
      if(!gain.pairs&&!loss.pairs)continue;
      const decision=gain.pairs>=3&&gain.gain>=5&&gain.wins*3>=gain.pairs*2?'Enable autocast':
        loss.pairs>=3&&loss.gain>=5&&loss.wins*3>=loss.pairs*2?'Leave autocast off':
        Math.max(gain.pairs,loss.pairs)<3?'More matched hunts needed':'No clear advantage';
      const key=JSON.stringify([condition.room,condition.cave,condition.size,on[0]?.spellRank]);
      const match={room:condition.room,cave:condition.cave,name:condition.name,size:condition.size,gain,loss,decision,spellRank:on[0]?.spellRank};
      const prior=best.get(key);
      if(!prior||Math.max(gain.pairs,loss.pairs)>Math.max(prior.gain.pairs,prior.loss.pairs))best.set(key,match);
    }
  }
  return [...best.values()].sort((a,b)=>b.gain.pairs-a.gain.pairs||b.loss.pairs-a.loss.pairs);
}

function renderWayfareRecommendations(root,matches){
  const heading=document.createElement('h2'),note=document.createElement('p');
  heading.textContent='Sonia’s Wayfare';
  note.textContent=matches.length?
    'Compares charm-free kill XP per hour in matched hunts with the same room, party, gear, mana and other autocasts. A recommendation needs a median gain of at least 5% and wins in at least two thirds of three or more independent pairs.':
    'Try rank 6 autocast in rooms where Sonia spends time moving between packs. Leave it off when the party needs to hold position. No matched Wayfare hunts with cast tracking are available yet.';
  root.replaceChildren(heading,note);
  if(matches.length)metricTable(root,['Room','Party size','Spell rank','Auto on vs. off','Recommendation'],matches.map(m=>[
    roomLabel(m.room,m.cave,m.name),m.size||'—',m.spellRank||'—',
    m.gain.pairs?swapSummary(m.gain):'No nonzero off baseline',m.decision
  ]));
}
