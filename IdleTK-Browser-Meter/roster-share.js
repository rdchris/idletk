let partyShareMode='total';
const partyShareReadings=new WeakMap(),partyShareMembers=new Map();
function rosterClassIcon(name,person){
  const role=String(person.role||'').toLowerCase();
  if(['warrior','rogue','mage','poet'].includes(role))return role+'.png';
  return (name.toLowerCase()==='sonia'?'poet':'ally')+'.png';
}
function partyShareReading(view,mode){
  let cached=partyShareReadings.get(view);
  if(!cached)partyShareReadings.set(view,cached=new Map());
  if(cached.has(mode))return cached.get(mode);
  const measured=mode==='total'||Number.isFinite(view.supportDamage);
  const rows=mode==='total'?view.party:view.party.map(member=>({name:member.name,
    damage:measured?(mode==='support'?member.supportDamage:member.damage-member.supportDamage):null}));
  const total=measured?rows.reduce((sum,row)=>sum+row.damage,0):null;
  const slices=[...rows].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const reading={rows,total,slices};
  cached.set(mode,reading);
  return reading;
}
function createShareMember(name){
  const item=document.createElement('li'),button=document.createElement('button');
  button.type='button';button.onclick=()=>chooseActor(name);item.append(button);
  const sliceColor=color('actor'+name);
  item.style.setProperty('--slice',sliceColor);
  const label=document.createElement('span');label.textContent=name;
  const amount=document.createElement('strong');
  const bar=document.createElement('i');bar.setAttribute('aria-hidden','true');
  button.append(label,amount,bar);
  const face=document.createElement('button');face.type='button';face.tabIndex=-1;face.className='partyFace';
  face.onclick=button.onclick;
  face.style.setProperty('--slice',sliceColor);
  const image=document.createElement('img');image.alt='';face.append(image);
  const line=document.createElement('i');line.className='partyFaceLine';
  $('partyFaces').append(line,face);
  return {item,button,amount,face,image,line};
}
function positionShareFace(member,position){
  const {face,line}=member;
  face.hidden=!position;
  line.hidden=position?.fromX===undefined;
  if(!position)return;
  const {x,y,size,fromX,fromY}=position;
  face.style.left=x+'%';face.style.top=y+'%';face.style.width=size+'%';
  if(!line.hidden){
    line.style.left=fromX+'%';line.style.top=fromY+'%';
    line.style.width=Math.hypot(x-fromX,y-fromY)+'%';
    line.style.transform='rotate('+Math.atan2(y-fromY,x-fromX)+'rad)';
  }
}
function drawPartyShare(view,people,party){
  const {rows,total,slices}=partyShareReading(view,partyShareMode);
  const positions=partyFacePositions(slices,total,party);
  const legend=$('partyShareLegend');
  const unit=partyShareMode==='total'?'damage':partyShareMode+' damage';
  legend.setAttribute('aria-label','Party '+unit+' shares');
  $('shareOverview').classList.toggle('emptyShare',!total);
  const reading=$('partyPieLabel');
  if(total)pie('partyPie',slices,total,'actor',chooseActor,null,unit);
  else setText(reading,total===null?'The personal and support split is unavailable for this hunt.':'No '+unit+' recorded yet.');
  const present=new Set(rows.map(r=>r.name));
  for(const [name,member] of partyShareMembers){
    if(present.has(name))continue;
    member.item.remove();member.face.remove();member.line.remove();partyShareMembers.delete(name);
  }
  let cursor=legend.firstElementChild;
  for(const row of rows){
    const {name}=row,person=people[name]||{};
    let member=partyShareMembers.get(name);
    if(!member)partyShareMembers.set(name,member=createShareMember(name));
    if(member.item!==cursor){
      if(member.item.parentNode===legend&&legend.moveBefore)legend.moveBefore(member.item,cursor);
      else legend.insertBefore(member.item,cursor);
    }
    cursor=member.item.nextElementSibling;
    const fraction=total?row.damage/total:0;
    const percentage=total?(100*fraction).toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
    setText(member.amount,percentage);
    member.item.style.setProperty('--share',100*fraction+'%');
    const detail=name+' · '+percentage+' · '+(Number.isFinite(row.damage)?fmt.format(row.damage):'—')+' '+unit;
    member.button.title=detail;member.button.setAttribute('aria-label',detail+' · View skills');
    member.face.title=detail;
    const source=person.face||rosterClassIcon(name,person);
    if(member.source!==source){
      member.source=source;
      member.image.classList.toggle('classFace',!person.face);
      member.image.onerror=()=>{
        member.image.onerror=null;member.image.classList.add('classFace');member.image.src=rosterClassIcon(name,person);
      };
      member.image.src=source;
    }
    const position=positions.get(name);
    // Larger rosters keep additional portraits beside their legend entries.
    const inLegend=!!row.damage&&!position&&!!total;
    if(inLegend){
      if(member.image.parentNode!==member.button)member.button.prepend(member.image);
    }else if(member.image.parentNode!==member.face)member.face.append(member.image);
    positionShareFace(member,position);
  }
}
$('partyShareModes').onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  hideFormula();
  partyShareMode=button.value;
  for(const option of $('partyShareModes').children)option.setAttribute('aria-pressed',String(option===button));
  draw(true);
};
