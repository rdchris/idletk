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
  const colors=distinctPartyColors(view.party);
  const byName=new Map(rows.map(row=>[row.name,row]));
  const slices=[...colors].map(([name,sliceColor])=>({...byName.get(name),sliceColor}));
  const reading={rows,total,slices,colors};
  cached.set(mode,reading);
  return reading;
}
function createShareMember(name){
  const item=document.createElement('li'),button=document.createElement('button');
  button.type='button';button.onclick=()=>chooseActor(name);item.append(button);
  button.setAttribute('aria-controls','skillPanel');
  const label=document.createElement('span');label.textContent=name;
  const amount=document.createElement('strong');
  const bar=document.createElement('i');bar.setAttribute('aria-hidden','true');
  button.append(label,amount,bar);
  const face=document.createElement('button');face.type='button';face.tabIndex=-1;face.className='partyFace';
  face.onclick=button.onclick;
  const image=document.createElement('img');image.alt='';image.className='faceThumb';const art=document.createElement('span');art.className='shareArt';
  const frame=document.createElement('span');frame.className='sharePortrait';frame.append(image);
  const weapon=document.createElement('img');weapon.className='shareWeapon';weapon.alt='';weapon.hidden=true;
  weapon.onerror=()=>{weapon.hidden=true;art.classList.remove('armed')};
  art.append(frame,weapon);face.append(art);
  $('partyFaces').append(face);
  return {item,button,amount,face,image,art,frame,weapon};
}
function positionShareFace(face,position){
  face.hidden=!position;
  if(!position)return;
  const {x,y,size}=position;
  face.style.left=x+'%';face.style.top=y+'%';face.style.width=size+'%';
}
function drawShareModel(member,source,position,plotWidth){
  if(!source||!position){
    if(member.model)member.model.hidden=true;
    return false;
  }
  let image=member.model;
  if(!image){
    image=document.createElement('img');image.alt='';image.hidden=true;
    image.addEventListener('load',()=>{updated=true});
    member.frame.append(image);member.model=image;
  }
  if(image.getAttribute('src')!==source)image.src=source;
  const {naturalWidth:w,naturalHeight:h}=image;
  // Use a whole pixel multiple and leave space for the border and a small inset.
  const diameter=plotWidth*position.size/100-8;
  const scale=image.complete&&w&&h?Math.floor(diameter/Math.hypot(w,h)):0;
  image.hidden=scale<1;
  if(image.hidden)return false;
  showPortrait(image,source,'center',scale*Math.max(w,h));
  return true;
}
function drawPartyShare(view,people){
  const {rows,total,slices,colors}=partyShareReading(view,partyShareMode);
  const positions=partyFacePositions(slices,total);
  const plotWidth=$('partyPie').clientWidth;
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
    member.item.remove();member.face.remove();partyShareMembers.delete(name);
  }
  let cursor=legend.firstElementChild;
  for(const row of rows){
    const {name}=row,person=people[name]||{};
    let member=partyShareMembers.get(name);
    if(!member)partyShareMembers.set(name,member=createShareMember(name));
    const sliceColor=colors.get(name);
    member.item.style.setProperty('--slice',sliceColor);
    member.face.style.setProperty('--slice',sliceColor);
    if(member.item!==cursor){
      if(member.item.parentNode===legend&&legend.moveBefore)legend.moveBefore(member.item,cursor);
      else legend.insertBefore(member.item,cursor);
    }
    cursor=member.item.nextElementSibling;
    const fraction=total?row.damage/total:0;
    const percentage=total?(100*fraction).toLocaleString(undefined,{maximumFractionDigits:1})+'%':'—';
    setText(member.amount,percentage);
    member.item.style.setProperty('--share',100*fraction+'%');
    const equipped=person.equipped||'';
    if(member.equipped!==equipped){
      member.equipped=equipped;
      const weapon=equipped&&rankWeapon(equipped);
      member.weaponLabel=weapon?.label;
      member.weapon.hidden=!weapon?.icon;
      member.art.classList.toggle('armed',!!weapon?.icon);
      if(weapon?.icon)member.weapon.src='weapon-icons/'+weapon.icon+'.png';
      else member.weapon.removeAttribute('src');
    }
    const detail=name+' · '+percentage+' · '+(Number.isFinite(row.damage)?fmt.format(row.damage):'—')+' '+unit+(member.weaponLabel?' · '+member.weaponLabel:'');
    member.button.title=detail;member.button.setAttribute('aria-label',detail+' · View combat details');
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
    const standing=drawShareModel(member,member.weapon.hidden&&person.pose==='front-idle'&&person.portrait,position?.model,plotWidth);
    member.image.hidden=standing;
    const inLegend=row.damage>0&&!position&&total>0;
    if(inLegend){
      if(member.art.parentNode!==member.button)member.button.prepend(member.art);
    }else if(member.art.parentNode!==member.face)member.face.append(member.art);
    positionShareFace(member.face,standing?position.model:position);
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
