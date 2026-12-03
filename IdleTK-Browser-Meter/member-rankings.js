function addMemberSituation(situations,row,segment) {
  if(row.source!=='Capture'||row.sentryRoom!==true||row.sentryDamageUnavailable||!(row.duration>0))return;
  const lineup=[...new Set((row.lineup||'').split(' / ').filter(Boolean))].sort();
  const key=JSON.stringify([row.cave||'',row.room||'',row.size||0,lineup]);
  let situation=situations.get(key);
  if(!situation){
    situation={room:roomLabel(row.room,row.cave,row.roomName),size:row.size,lineup,segments:new Map(),members:new Map()};
    situations.set(key,situation);
  }
  situation.segments.set(segment,Math.max(row.duration,situation.segments.get(segment)||0));
  for(const name of lineup)if(!situation.members.has(name))situation.members.set(name,null);
  if(!row.actor||['Unassigned','Ally'].includes(row.role)||['Troops','Spirits','Shared venom'].includes(row.actor))return;
  const member=situation.members.get(row.actor)||{damage:0,support:0,weapons:new Set()};
  member.damage+=row.damage;
  member.support=addSupportDamage(member.support,archivedSupportDamage(row));
  if(row.weapon)member.weapons.add(readableItem(row.weapon));
  situation.members.set(row.actor,member);
}

function rankedMemberRows(situation,ms) {
  const rows=[...situation.members].map(([name,member])=>({
    name,weapons:member?[...member.weapons].join(' / '):'',scores:member?damageMetrics(member.damage,member.support,ms).slice(0,3):[null,null,null],ranks:[]
  }));
  for(let i=0;i<3;i++){
    const ordered=rows.filter(row=>Number.isFinite(row.scores[i])).sort((a,b)=>b.scores[i]-a.scores[i]);
    ordered.forEach((row,j)=>{row.ranks[i]=j&&row.scores[i]===ordered[j-1].scores[i]?ordered[j-1].ranks[i]:j+1});
  }
  return rows.sort((a,b)=>(a.ranks[0]??Infinity)-(b.ranks[0]??Infinity)||a.name.localeCompare(b.name));
}

function renderMemberSituations(situations) {
  const panel=document.createElement('section'),heading=document.createElement('h2');
  heading.textContent='Member rankings by situation';panel.append(heading);
  const note=document.createElement('p');
  note.textContent=situations.size?'Each rank compares members over the same captured Sentry time. Ties share a rank. A dash means the measurement is unavailable.':'No confirmed Sentry damage interval was recorded for this hunt.';
  panel.append(note);
  for(const situation of situations.values()){
    const ms=[...situation.segments.values()].reduce((total,time)=>total+time,0);
    const group=document.createElement('details'),title=document.createElement('summary');
    title.textContent=[situation.room,situation.size?situation.size+'-person party':'Unknown party size',comparisonDuration(ms),situation.lineup.join(', ')].filter(Boolean).join(' · ');
    group.open=situations.size===1;group.append(title);panel.append(group);
    const rows=rankedMemberRows(situation,ms);
    metricTable(group,['Member','Weapon','Total rank','Total DPS','Personal rank','Personal DPS','Support rank','Support DPS'],rows.map(row=>[
      row.name,row.weapons||'-',...row.scores.flatMap((score,i)=>[row.ranks[i]??'-',Number.isFinite(score)?format(score):'-'])
    ]));
  }
  return panel;
}

function recentCharacterRates(rows){
  const characters=new Map();
  for(const row of rows){
    if(!isDragonSix(row.cave)&&!/^(?:hill[ _]+ogres|hamecho)[ _]*6$/i.test(String(row.cave||'').trim()))continue;
    if(!row.actor||row.sentryDamageUnavailable||!Number.isFinite(row.damage)||row.damage<0)continue;
    if(row.role!=='Player'&&row.actor.toLowerCase()!=='sonia'&&
        !row.lineup?.split(' / ').includes(row.actor)&&!Object.hasOwn(buildSlots,String(row.role||'').toLowerCase()))continue;
    if(row.sentryRoom!==true&&!(row.sentryMs>0))continue;
    const ms=recordedSentryMs(row);
    if(!(ms>0))continue;
    const total=characters.get(row.actor)||{ms:0,damage:0};
    total.ms+=ms;
    total.damage+=row.damage;
    characters.set(row.actor,total);
  }
  return new Map([...characters].map(([actor,{ms,damage}])=>[actor,damage*1000/ms]));
}

async function recentCharacterRanks(){
  const hunts=[];
  await visitCompactEvidenceHunts((records,{id})=>{
    const rows=records.filter(row=>row.source==='Capture'&&row.hunt);
    if(!leaderboardCapture(rows).eligible||!rows.some(row=>row.huntComplete)||rows.some(isPalaceRun))return;
    const rates=recentCharacterRates(rows);
    if(rates.size)hunts.push({id,end:rows.reduce((end,r)=>Math.max(end,r.date||r.started||0),0),rates});
  });
  const characters=new Map();
  for(const {rates} of hunts.sort((a,b)=>b.end-a.end||a.id.localeCompare(b.id))){
    for(const [actor,dps] of rates){
      const total=characters.get(actor)||{actor,hunts:0,damageRate:0};
      if(total.hunts>=10)continue;
      total.hunts++;
      total.damageRate+=dps;
      characters.set(actor,total);
    }
  }
  return [...characters.values()].map(({actor,hunts,damageRate})=>({actor,hunts,dps:damageRate/hunts}))
    .sort((a,b)=>b.dps-a.dps||a.actor.localeCompare(b.actor)).slice(0,10);
}
