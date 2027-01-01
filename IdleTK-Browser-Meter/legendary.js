// Keep support transfers out of the direct-only combat view. A dash means
// that a hit lacked verified HP or that there was no useful baseline.
function legendaryRows(actors){
  const rows=[];
  for(const [actor,stats] of actors)for(const p of Object.values(stats.positions||{})){
    if(p.rarity!=='legendary'||(!p.turns&&p.direct===0))continue;
    const damage=p.direct;
    const estimate=p.lost&&p.targets>=3&&p.fired>=2&&p.forced>0?
      p.forced*p.lost/p.targets:null;
    rows.push({...p,actor,damage,estimate});
  }
  const order={main:0,bag:1,hand:2,recruit:3,unknown:4};
  return rows.sort((a,b)=>order[a.slot]-order[b.slot]||a.number-b.number||a.actor.localeCompare(b.actor));
}
function drawLegendary(actors,ms,effective){
  const luck=$('luckSummary');
  if(luck){
    let hits=0,gross=0;
    for(const [,stats] of actors)for(const skill of Object.values(stats.skills||{})){
      hits+=skill.luckyBreakHits||0;
      gross+=skill.luckyBreakGross||0;
    }
    const frame=previousDebuffFrame,age=frame?elapsed()-frame.time:Infinity;
    const active=frame&&ready&&activeCave&&frame.room===context&&frame.epoch===roomEpoch&&age>=0&&age<=1500&&
      frame.partyBuffEnds?.['Lucky break']>frame.now+age;
    const covered=huntBuffUptime.effects['Lucky break']||0;
    const uptime=covered&&huntBuffUptime.observedMs?' · '+(100*covered/huntBuffUptime.observedMs).toFixed(1)+'% sampled party uptime':'';
    luck.hidden=!(active||covered||hits||gross);
    if(!luck.hidden)setText(luck,'Luck amulet · Lucky break'+(active?' ACTIVE':'')+uptime+' · '+hits+(hits===1?' hit':' hits')+' · '+
      meterNumber(gross)+' gross damage during the buff across all sources in this selection. Includes base damage. Second rolls are unknown.');
  }
  const rows=legendaryRows(actors),root=$('legendRows');
  const fmt=value=>Number.isFinite(value)?meterNumber(Math.round(value)):'—';
  const total=rows.reduce((sum,p)=>sum+p.damage,0);
  setText($('legendTotal'),'Legendary weapons · '+fmt(total)+(effective?' effective':' gross')+' damage');
  root.replaceChildren();
  if(!rows.length){
    root.textContent='Waiting for a verified legendary weapon hit or Retribution turn.';
    return;
  }
  function add(parent,tag,text){
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    parent.append(node);return node;
  }
  for(const p of rows){
    const row=add(root,'article'),source=add(row,'div'),amount=add(row,'div'),turns=add(row,'div');
    turns.className='opportunities';
    add(source,'b',readableItem(p.item).replace(/ p+$/,plus=>'+'.repeat(plus.length-1)).replace(/\b[a-z]/g,c=>c.toUpperCase()));
    add(source,'small',p.actor+' · '+positionLabel(p));
    add(amount,'b',fmt(p.damage)+' damage');
    add(amount,'small',fmt(ms>0?p.damage*1000/ms:NaN)+' direct DPS');
    add(amount,'small',fmt(ms>0?p.damage*60000/ms:NaN)+' DMG/M');
    if(['archmagus_staff','hand_drum','sea_staff','ardent_spear','demented_lance','ceremonial_blade'].includes(p.family)){
      add(turns,'small','Vortex · tagged hits only');
      continue;
    }
    const recruit=p.slot==='recruit';
    add(amount,'small',(recruit?'Retribution ':'Overcharge ')+fmt(p.forced));
    if(!p.turns){
      add(turns,'small',recruit?'No Retribution turns observed':'Outside companion order');
      continue;
    }
    const empty=p.turns-p.fired-p.denied;
    add(turns,'b',p.fired+' fired · '+p.denied+' lost turn'+(p.denied===1?'':'s'));
    const possible=p.targets+p.lost;
    if(possible){
      const percent=100*p.lost/possible;
      const bar=add(turns,'span');bar.className='orderBar';
      add(bar,'i').style.width=percent+'%';
      add(turns,'small',p.lost+' of '+possible+' targets lost ('+percent.toFixed(1)+'%)');
    }
    if(empty)add(turns,'small',empty+' empty at start or unverified');
    if(p.lost)add(turns,'small',p.estimate==null?'Too few hits to estimate loss':'Est. '+fmt(p.estimate)+' damage displaced');
  }
}

// The party total already contains the bonus. Back it out for a single-effect
// scenario. These estimates must never enter the damage or support ledger.
function drawLiveVortex(state,ms,total,effective){
  const root=$('vortexLive');
  if(!root)return;
  root.hidden=!state?.effects?.length||!(ms>0&&total>0);
  if(root.hidden)return;
  root.replaceChildren();
  const rate=total*1000/ms;
  const title=document.createElement('strong');
  title.textContent='Vortex · estimated share of '+meterNumber(Math.round(rate))+(effective?' effective':' gross')+' group DPS';
  root.append(title);
  const assumption=document.createElement('p');
  assumption.textContent='Current effects applied to the hunt average. Model uses 75% coverage, 80% repeatable damage, 50% spells, one roll/s, 4 wounds, 75% player share, half below threshold and 2 bloom targets at 70% damage. Includes tagged hits. Do not add to totals.';
  root.append(assumption);
  for(const id of new Set(state.effects)){
    const drop=vortexDrops.find(d=>d[1]===id);
    if(!drop)continue;
    const boost=vortexRate(id,{...state,dps:rate,interval:1,spells:50,player:75,eligible:80,wounds:4,
      cover:id==='daemon_heart'?(state.ready?100:0):75,low:50,targets:2,retained:70});
    const row=document.createElement('div');
    const amount=id==='ardent_spear'?Math.min(rate,boost*rate/(1+.30*.75)):boost*rate/(1+boost);
    row.textContent=readableItem(id)+' · '+drop[3]+' · '+(Number.isFinite(amount)?'≈ '+meterNumber(Math.round(amount))+' DPS':'—');
    root.append(row);
  }
}
