const caveHistoryLimit=10;
const caveHistoryMinMs=5*60000;

function exactRoomCave(key,cave){
  const [map,parent]=String(key||'').toUpperCase().split('|');
  if(!(locationName(cave)||caveCatalog.get(map)?.cave||caveCatalog.get(parent)?.cave))return null;
  const name=caveLabel(key,cave);
  // Older family-only captures cannot distinguish tiers that share a physical map.
  return /^(?:unknown cave|dog|dragon|horse|monkey|ox|pig|rabbit|rat|rooster|sheep|snake|tiger)$/i.test(name)?null:name;
}

function comparisonCave(report){
  if(!report.completed||report.excluded||!(report.duration>0)||!Number.isFinite(report.started))return null;
  const names=new Set();
  for(const room of report.roomYields||[]){
    if(!room.ms&&!room.damage)continue;
    const cave=exactRoomCave(room.key,room.cave);
    if(!cave)return null;
    names.add(cave);
  }
  return names.size===1?[...names][0]:null;
}

async function withPreviousHunt(report){
  const cave=comparisonCave(report);
  if(!cave)return report;
  const hunts=[],result={...report,caveHistory:{cave,hunts}};
  if(report.duration<=caveHistoryMinMs)return result;
  const seen=new Set(await excludedHuntKeys());
  if(seen.has(report.id))return report;
  seen.add(report.id);
  // The first row encountered for each hunt is its latest capture. Read its segments
  // in the same transaction so completion, roster and results come from one snapshot.
  await transact('runs','readonly',store=>{
    const range=IDBKeyRange.bound(['Capture',0],['Capture',report.started]);
    const request=store.index('captureDate').openCursor(range,'prev');
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const row=cursor.value;
      if(seen.has(row.hunt)){cursor.continue();return}
      seen.add(row.hunt);
      if((row.duration||row.damage)&&exactRoomCave(row.room,row.cave)!==cave){cursor.continue();return}
      const measures=huntMeasurements(row.hunt);
      visitStoredRuns(store,'hunt',IDBKeyRange.only(row.hunt),measures.add,()=>{
        const {report:prior}=measures.finish();
        if(prior.ended<=report.started&&prior.duration>caveHistoryMinMs&&comparisonCave(prior)===cave){
          if(!hunts.length)result.previousHunt=compareConsecutiveHunts(prior,report,cave);
          hunts.push(caveHuntResult(prior));
        }
        if(hunts.length<caveHistoryLimit)cursor.continue();
      });
    };
  });
  return result;
}

function caveHuntResult(report){
  const {id,ended,duration,xp,total,roster}=report;
  return {id,ended,duration,xp,xpRate:Number.isFinite(xp)?xp*3600000/duration:null,dps:total*1000/duration,
    members:roster.map(m=>({name:m.actor,weapons:m.weapons.map(readableItem).join(' / ')||'Unknown weapon',dps:m.damage*1000/duration}))};
}

function comparisonMembers(report){
  const members=new Map(report.roster.map(member=>{
    const [dps,personal,support]=damageMetrics(member.damage,member.supportDamage,report.duration);
    return [member.actor,{dps,personal,support,procDps:0,weapons:member.weapons.map(readableItem).sort().join(' / '),kits:new Set()}];
  }));
  const lineups=new Set();
  for(const row of report.rows){
    const member=members.get(row.actor);
    if(member){
      if(row.kit)member.kits.add(row.kit);
      member.procDps+=(row.proc||0)*1000/report.duration;
    }
    if(!row.ms)continue;
    const names=(row.lineup||'').split(' / ').filter(Boolean).sort();
    if(row.size!==names.length+1||new Set(names).size!==names.length||names.some(name=>!members.has(name)))lineups.add(null);
    else lineups.add(JSON.stringify(names));
  }
  const lineup=lineups.size===1?[...lineups][0]:null;
  return {members,recruits:lineup?JSON.parse(lineup):null};
}

const comparisonNumber=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
function signedHuntNumber(n){
  return (n>0?'+':'')+comparisonNumber.format(n);
}

function comparisonDuration(ms){
  return Math.floor(ms/60000)+'m '+Math.floor(ms/1000%60)+'s';
}

function renderCaveHistory(root,report,{cave,hunts}){
  const panel=document.createElement('section');
  panel.className='previousHunt caveHistory';
  root.prepend(panel);
  const add=(tag,text,parent=panel)=>{
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  };
  add('h2',cave+' hunt history');
  if(report.duration<=caveHistoryMinMs){
    add('p','This hunt lasted '+comparisonDuration(report.duration)+'. Comparisons count hunts over 5 minutes.');
    return;
  }
  const current=caveHuntResult(report),runs=[current,...hunts];
  const number=n=>Number.isFinite(n)?Math.round(n).toLocaleString():'—';
  const measured=hunts.filter(h=>Number.isFinite(h.xp));
  const ms=measured.reduce((sum,h)=>sum+h.duration,0);
  if(ms){
    const baseline=measured.reduce((sum,h)=>sum+h.xp,0)*3600000/ms;
    let change='';
    if(Number.isFinite(current.xpRate)){
      const delta=current.xpRate-baseline;
      change=' This hunt was '+signedHuntNumber(Math.round(delta))+' XP/hr'+(baseline>0?' ('+signedHuntNumber(100*delta/baseline)+'%)':'')+' from that pace.';
    }
    add('p','The prior pace was '+number(baseline)+' XP/hr across '+measured.length+' earlier '+(measured.length===1?'hunt':'hunts')+' with recorded XP, weighted by capture time.'+change);
  }else if(hunts.length)add('p','XP was unavailable for the earlier hunts.');
  if(hunts.length){
    add('p','Showing the latest '+hunts.length+' qualifying '+(hunts.length===1?'hunt':'hunts')+' before this one. A positive XP/hr difference means this hunt was faster.');
  }else add('p','First qualifying hunt recorded for '+cave+'. Future hunts over 5 minutes can use this result.');
  const wrap=add('div','');wrap.className='tablewrap';
  const finished=run=>new Date(run.ended).toLocaleString();
  metricTable(wrap,['Hunt','Captured','Kill XP','XP/hour','XP/hr difference','Party DPS','Party'],runs.map(run=>[
    run===current?'This hunt':finished(run),comparisonDuration(run.duration),number(run.xp),number(run.xpRate),
    run!==current&&Number.isFinite(current.xpRate)&&Number.isFinite(run.xpRate)?signedHuntNumber(Math.round(current.xpRate-run.xpRate)):'—',
    number(run.dps),''
  ]),{key:'caveHistoryResults',skip:[6],descending:[0,1,2,3,4,5],initial:{col:0,desc:true}});

  const title=add('h3',''),party=add('div','');party.className='tablewrap';
  const rows=[...wrap.querySelector('tbody').rows];
  const buttons=rows.map((row,i)=>{
    const run=runs[i],button=add('button',run.members.length+(run.members.length===1?' member':' members'),row.cells[6]);
    button.type='button';button.setAttribute('aria-label','Show party and weapons for '+(i?finished(run):'this hunt'));
    row.cells[0].dataset.sortValue=run.ended;
    if(!i)row.cells[0].title=finished(run);
    for(const [col,value] of [[1,run.duration],[2,run.xp],[3,run.xpRate],[5,run.dps]])
      row.cells[col].dataset.sortValue=Number.isFinite(value)?value:'';
    row.cells[4].dataset.sortValue=i&&Number.isFinite(current.xpRate)&&Number.isFinite(run.xpRate)?current.xpRate-run.xpRate:'';
    button.onclick=()=>showParty(i);
    return button;
  });
  function showParty(index){
    const run=runs[index];
    buttons.forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(index===i));
      rows[i].classList.toggle('selected',index===i);
    });
    title.textContent='Party and weapons · '+(index===0?'This hunt':finished(run));
    party.replaceChildren();
    if(run.members.length)metricTable(party,['Party member','Equipped weapon(s)','Total DPS'],
      run.members.map(m=>[m.name,m.weapons,number(m.dps)]));
    else add('p','Party members were unavailable for this hunt.',party);
  }
  showParty(0);
}

function compareConsecutiveHunts(previous,current,cave){
  const before=comparisonMembers(previous),after=comparisonMembers(current);
  const names=new Set([...before.members.keys(),...after.members.keys()]);
  const members=[...names].map(name=>{
    const old=before.members.get(name),now=after.members.get(name);
    return {name,old,now,delta:(now?.dps||0)-(old?.dps||0)};
  });
  const byName=new Map(members.map(row=>[row.name,row]));
  const rotationKnown=!!(before.recruits&&after.recruits);
  const left=rotationKnown?before.recruits.filter(name=>!after.recruits.includes(name)):[];
  const joined=rotationKnown?after.recruits.filter(name=>!before.recruits.includes(name)):[];
  const rotated=new Set([...left,...joined]);
  const rotationDelta=[...rotated].reduce((sum,name)=>sum+byName.get(name).delta,0);
  const bottom=before.recruits?[...before.recruits].sort((a,b)=>byName.get(a).old.dps-byName.get(b).old.dps||a.localeCompare(b)).slice(0,2):[];
  const focus=[...new Set([...left,...joined,...bottom])].map(name=>byName.get(name));
  function contributionDetail(rows){
    let personal=0,support=0,proc=0,knownSplit=true;
    for(const {old,now} of rows){
      if(old?.personal===null||now?.personal===null)knownSplit=false;
      proc+=(now?.procDps||0)-(old?.procDps||0);
      personal+=(now?.personal||0)-(old?.personal||0);
      support+=(now?.support||0)-(old?.support||0);
    }
    const details=[];
    if(knownSplit)details.push('personal '+signedHuntNumber(personal)+', support '+signedHuntNumber(support));
    if(Math.abs(proc)>=0.05)details.push('recorded weapon proc DPS '+signedHuntNumber(proc));
    return details.join(' · ');
  }
  const factors=[];
  for(const {name,old,now,delta} of members){
    if(rotated.has(name)||!delta)continue;
    const notes=[];
    if(old&&now){
      if(old.weapons!==now.weapons)notes.push(old.weapons+' → '+now.weapons);
      const kits=m=>[...m.kits].sort().join(' | ');
      if(old.kits.size&&now.kits.size&&kits(old)!==kits(now))notes.push('kit changed from '+kits(old)+' to '+kits(now));
      const detail=contributionDetail([{old,now}]);
      if(detail)notes.push(detail);
    }else notes.push(old?'only recorded in the previous hunt':'only recorded in this hunt');
    factors.push({name,delta,detail:notes.join(' · ')});
  }
  if(rotated.size)factors.push({name:'Recruit rotation',delta:rotationDelta,detail:contributionDetail([...rotated].map(name=>byName.get(name)))});
  const partyDps=r=>1000*r.total/r.duration;
  const otherDps=r=>1000*(r.total-r.roster.reduce((sum,m)=>sum+m.damage,0))/r.duration;
  const other=otherDps(current)-otherDps(previous);
  if(other)factors.push({name:'Other credited sources',delta:other,detail:''});
  factors.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.name.localeCompare(b.name));

  const rate=(r,key,unit)=>{
    if(!r.roomYields.every(room=>Number.isFinite(room[key])))return null;
    return r.roomYields.reduce((sum,room)=>sum+room[key],0)*unit/r.duration;
  };
  const xpRate=r=>Number.isFinite(r.xp)?r.xp*3600000/r.duration:null;
  const metrics=[['Party DPS',partyDps(previous),partyDps(current)],['Kill XP/hour',xpRate(previous),xpRate(current)],
    ['Kills/min',rate(previous,'kills',60000),rate(current,'kills',60000)]];
  const context=[];
  const caps=r=>r.manaRange&&[...new Set(r.manaRange)].map(n=>comparisonNumber.format(n)).join('–');
  if(caps(previous)!==caps(current))context.push('Sonia’s max mana '+(caps(previous)||'unrecorded')+' → '+(caps(current)||'unrecorded'));
  const oldCombat=rate(previous,'combatMs',100),newCombat=rate(current,'combatMs',100);
  if(oldCombat!==null&&newCombat!==null&&Math.abs(oldCombat-newCombat)>=1)
    context.push('in combat '+comparisonNumber.format(oldCombat)+'% → '+comparisonNumber.format(newCombat)+'% of capture time');
  const rooms=new Map();
  for(const [report,side] of [[previous,'old'],[current,'now']])for(const room of report.roomYields){
    const share=rooms.get(room.key)||{old:0,now:0,label:reportRoomLabel(room)};
    share[side]+=room.ms*100/report.duration;
    rooms.set(room.key,share);
  }
  const shift=[...rooms.values()].sort((a,b)=>Math.abs(b.now-b.old)-Math.abs(a.now-a.old))[0];
  if(shift&&Math.abs(shift.now-shift.old)>=1)context.push(shift.label+' took '+comparisonNumber.format(shift.old)+'% → '+comparisonNumber.format(shift.now)+'% of capture time');
  return {cave,ended:previous.ended,oldMs:previous.duration,newMs:current.duration,metrics,
    left,joined,bottom,rotationKnown,rotationDelta,focus,factors:factors.filter(f=>f.delta).slice(0,3),context};
}

function renderPreviousHunt(root,result){
  const panel=document.createElement('section');
  panel.className='previousHunt';
  panel.setAttribute('aria-label','Comparison with previous hunt');
  const add=(tag,text,parent=panel)=>{
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  };
  add('h2',result.cave+' · vs. most recent qualifying hunt');
  add('p','Previous hunt ended '+new Date(result.ended).toLocaleString()+'. Captured '+comparisonDuration(result.oldMs)+' previously and '+comparisonDuration(result.newMs)+' this hunt.');
  const metrics=add('dl','');metrics.className='comparisonMetrics';
  for(const [label,old,now] of result.metrics){
    const cell=add('div','',metrics);add('dt',label,cell);
    const both=Number.isFinite(old)&&Number.isFinite(now);
    const change=both?signedHuntNumber(now-old)+(old>0?' ('+signedHuntNumber(100*(now-old)/old)+'%)':''):'—';
    add('dd',change,cell);
    const number=n=>Number.isFinite(n)?comparisonNumber.format(n):'—';
    add('small',number(old)+' → '+number(now),cell);
  }
  const swapped=result.left.length||result.joined.length;
  add('h3','Recruit rotation');
  if(swapped){
    const parts=[];
    if(result.left.length)parts.push('Out · '+result.left.join(', '));
    if(result.joined.length)parts.push('In · '+result.joined.join(', '));
    add('p',parts.join('   /   ')+'   ·   '+signedHuntNumber(result.rotationDelta)+' combined DPS change');
  }else add('p',result.rotationKnown?'The recruit lineup stayed the same.':'The recorded lineup changed within a hunt or was incomplete.');
  if(result.focus.length){
    if(result.bottom.length)add('p','Previous lowest '+(result.bottom.length===1?'contributor':'contributors')+' among recruits · '+result.bottom.join(', ')+'.');
    const table=add('div','');table.className='tablewrap';
    metricTable(table,['Recruit / weapon','Previous DPS','This hunt DPS','Δ total DPS'],result.focus.map(({name,old,now,delta})=>{
      const weapons=[...new Set([old?.weapons,now?.weapons].filter(Boolean))].join(' → ');
      return [name+' · '+weapons,old?comparisonNumber.format(old.dps):'—',now?comparisonNumber.format(now.dps):'—',signedHuntNumber(delta)];
    }));
  }
  add('h3','Biggest changes in party DPS');
  if(result.factors.length){
    const list=add('ul','');
    for(const factor of result.factors){
      const item=add('li','',list);
      add('strong',factor.name+' '+signedHuntNumber(factor.delta)+' DPS',item);
      if(factor.detail)item.append(' · '+factor.detail);
    }
  }else add('p','All recorded contributions held steady.');
  if(result.context.length)add('p','Hunt conditions · '+result.context.join('. ')+'.');
  root.prepend(panel);
}
