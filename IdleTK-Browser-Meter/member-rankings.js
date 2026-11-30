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
  if(!row.actor||['Unassigned','Ally'].includes(row.role)||['Troops','Spirits','Shared venom'].includes(row.actor)||!Number.isFinite(row.damage))return;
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


