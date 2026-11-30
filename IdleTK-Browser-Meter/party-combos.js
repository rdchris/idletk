// Keep ten partial lineups at each size. Future weapon families can extend every
// partial lineup equally, so a discarded prefix cannot enter the final top ten.
function projectedCombos(ranked,slots,theory,excluded){
  const families=new Map();
  ranked.forEach((row,index)=>{
    if(excluded.has(row.actor)||!identifiedPartyWeapon(row.weapon)||(theory&&!Number.isFinite(row.projected)))return;
    const family=tierFamily(row.weapon);
    if(!families.has(family))families.set(family,[]);
    families.get(family).push({row,score:theory?row.projected:-(index+1)});
  });
  const best=Array.from({length:slots+1},()=>[]);
  best[0]=[{members:[],score:0}];
  for(const group of families.values()){
    for(let count=slots;count>0;count--){
      const choices=best[count].slice();
      for(const prefix of best[count-1])for(const {row,score} of group){
        choices.push({members:[...prefix.members,row],score:prefix.score+score});
      }
      best[count]=choices.sort((a,b)=>b.score-a.score).slice(0,10);
    }
  }
  return best[slots];
}

function rankedPartyCombos(plan,format,theory,unavailable){
  const excluded=new Set(unavailable),seen=new Set(),results=[];
  const record=row=>{
    const key=JSON.stringify(row.members.map(m=>m.actor).sort());
    if(seen.has(key))return;
    seen.add(key);results.push(row);
  };
  if(!theory){
    const observed=[];
    for(const entry of format.lineups.values()){
      const [leader,...members]=entry.members;
      if(members.some(m=>excluded.has(m.actor)))continue;
      observed.push({leader,members,bag:entry.bag,runs:entry.rates.length,score:median(entry.rates)});
    }
    observed.sort((a,b)=>b.score-a.score||b.runs-a.runs);
    for(const row of observed){record(row);if(results.length===10)return results}
  }
  for(const row of projectedCombos(plan.ranked,format.size-1,theory,excluded)){
    record({...row,leader:{actor:'Sonia',weapon:'sa_san_dark_staff_ppp'}});
    if(results.length===10)break;
  }
  return results;
}

function comboPairing(members,bag){
  const withFamily=family=>members.find(m=>tierFamily(m.weapon)===family);
  const leaf=withFamily('spectral_leaf'),spear=withFamily('destiny_spear'),staff=withFamily('zibong_staff');
  if(leaf)return leaf.actor+' supplies Spectral Leaf charges for '+members.filter(m=>m!==leaf).map(m=>m.actor).join(', ')+' to spend on swings.';
  if(spear&&staff)return spear.actor+' can pin surviving enemies while '+staff.actor+' hits the room with Zibong Staff.';
  const axe=withFamily('white_moon_axe');
  if(axe)return 'Sonia’s Retribution can turn '+axe.actor+'’s White Moon Axe hit into room-wide damage.';
  if(staff)return staff.actor+' adds room-wide hits between Sonia’s Retribution casts.';
  if(tierFamily(bag||'')==='bluestones_cutlass')return 'The bagged cutlass can break armor for follow-up hits on surviving targets.';
  return 'Distinct recruit weapon families give Sonia different effects to trigger with Retribution.';
}

function showRankedCombos(root,plan,format,theory,unavailable){
  const rows=rankedPartyCombos(plan,format,theory,unavailable);
  const list=partyNode('ol','','partyComboList');
  for(const row of rows){
    const li=partyNode('li');
    const mana=format.cap||huntSimDefaults.mana;
    const tier=mana<7110000?0:format.size===4&&mana>=17500000?2:1;
    const pick=partyBagPicks(format.size,row.leader.weapon)[tier].pick;
    const observedBag=row.bag===undefined?'':row.bag.map(readableItem).join(', ')||'empty';
    const bag=readableItem(pick)+' (suggested)'+(observedBag?' · Recorded bag: '+observedBag:'');
    li.append(partyNode('strong',row.members.map(m=>m.actor).join(' + ')),
      partyNode('small',row.runs?partyFigure(row.score)+' median '+partyObjectives[format.objective]+' · '+row.runs+' qualifying hunt'+(row.runs===1?'':'s'):
        theory?partyFigure(row.score,' DPS')+' modeled recruit subtotal':'Trial combination · individual recruit ranks'),
      partyNode('small',row.members.map(m=>m.actor+' · '+readableItem(m.weapon)).join(' / ')),
      partyNode('div','Sonia · '+(row.leader.weapon==='sa_san_dark_staff_ppp'?'Sa San Dark Staff+++':readableItem(row.leader.weapon))+(row.runs?' (observed)':' + Immortality Charm++ (modeled baseline)')+' · Bag: '+bag),
      partyNode('div',comboPairing(row.members,pick)));
    list.append(li);
  }
  root.replaceChildren(rows.length?list:partyNode('p','Too few eligible recruits with distinct weapons for a full party.'));
}
