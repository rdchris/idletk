// Keep the image content on its native pixel grid. Spare frame space is whole-pixel padding.
function showPortrait(image,source,align='center',frame=128){
  if(image.getAttribute('src')===source&&image.dataset.portraitAlign===align&&image.dataset.portraitFrame===String(frame))return;
  image.classList.add('pixelPortrait');
  image.dataset.portraitAlign=align;
  image.dataset.portraitFrame=String(frame);
  image.width=frame;image.height=frame;image.style.padding='0';
  function fit(){
    const w=image.naturalWidth,h=image.naturalHeight;
    if(!w||!h)return;
    const scale=Math.max(1,Math.floor(frame/Math.max(w,h)));
    image.width=w*scale;image.height=h*scale;
    // A standing lineup shares a baseline and spaces members by their actual sprite widths.
    const gapX=align==='bottom'?0:Math.max(0,frame-image.width),gapY=Math.max(0,frame-image.height);
    const left=Math.floor(gapX/2),top=align==='bottom'?gapY:Math.floor(gapY/2);
    image.style.padding=[top,gapX-left,gapY-top,left].map(n=>n+'px').join(' ');
  }
  image.onload=fit;
  if(image.getAttribute('src')!==source)image.src=source;
  if(image.complete)fit();
}

function soniaBagBadge(items,source='Recorded bag'){
  const badge=document.createElement('span');
  badge.className='soniaBag';
  const contents=document.createElement('span');contents.className='bagItems';
  const pouch=document.createElement('img');
  pouch.className='bagPouch';pouch.src='icons/relic-pouch.png';pouch.alt='';
  badge.append(contents,pouch);
  if(source==='Last observed bag'&&items){
    const hint=document.createElement('small');hint.className='bagSource';hint.textContent='Last seen';contents.append(hint);
  }
  const texts=[];
  for(const item of items?.length?items:[items?'':null]){
    const weapon=item?rankWeapon(item):null;
    const row=document.createElement('span');row.className='bagItem';
    if(weapon?.icon){
      const sprite=document.createElement('img');
      sprite.className='bagWeapon';sprite.src='weapon-icons/'+weapon.icon+'.png';sprite.alt='';
      sprite.loading='lazy';sprite.onerror=()=>sprite.remove();row.append(sprite);
    }
    const label=weapon?.label||(item===null?'Unrecorded':'No active relic');
    const name=document.createElement('span');name.className='bagItemLabel';name.textContent=label;
    row.append(name);contents.append(row);texts.push(label);
  }
  badge.title=source+' · '+texts.join(' / ');
  badge.setAttribute('role','img');badge.setAttribute('aria-label',badge.title);
  return badge;
}

// Keep live table buttons and the featured portrait mounted across redraws and swaps.
const portraitBags=new WeakMap();
function updatePortraitBag(anchor,name,items){
  const prior=portraitBags.get(anchor);
  if(!items&&name?.toLowerCase()!=='sonia'){
    if(prior){prior.badge.remove();portraitBags.delete(anchor)}
    return;
  }
  const key=JSON.stringify(items);
  if(prior&&prior.key===key)return;
  const badge=soniaBagBadge(items);
  if(prior)prior.badge.replaceWith(badge);else anchor.after(badge);
  portraitBags.set(anchor,{key,badge});
}

function memberAvatar(member,profile,align,showBag=true,{celebrate=false}={}){
  const img=document.createElement('img');
  img.alt='';img.loading='lazy';
  const classes=['warrior','rogue','mage','poet'];
  const role=[member.role,profile?.role].map(r=>String(r||'').toLowerCase()).find(r=>classes.includes(r));
  const fallback=(role||(member.role==='Player'||member.name==='Sonia'?'poet':'ally'))+'.png';
  const png=value=>typeof value==='string'&&value.startsWith('data:image/png;base64,');
  const saved=png(member.portrait),latest=png(profile?.portrait);
  const posed=celebrate&&png(profile?.celebratePortrait);
  const standard=saved?member.portrait:latest?profile.portrait:fallback;
  img.title=saved?'Model captured during this hunt':latest?'Latest archived model':'Class portrait';
  img.onerror=()=>{img.onerror=null;img.title='Class portrait';showPortrait(img,fallback,align)};
  if(posed){
    const title=img.title, fallBack=img.onerror;
    img.title='Celebrate emote';
    img.onerror=()=>{img.onerror=fallBack;img.title=title;showPortrait(img,standard,align)};
  }
  showPortrait(img,posed?profile.celebratePortrait:standard,align);
  if(!showBag||(member.role!=='Player'&&member.name?.toLowerCase()!=='sonia'))return img;
  const group=document.createElement('span');group.className='soniaPortrait';
  group.append(img,soniaBagBadge(member.bagItems,member.bagSource));
  return group;
}

function latestBagItems(name,profile,model){
  if(profile?.role!=='Player'&&model?.role!=='Player'&&name?.toLowerCase()!=='sonia')return;
  const latest=model?.bagReading&&(!profile?.bagReading||model.bagAt>(profile.fieldTimes?.bagReading||0))?model:profile;
  return recordedBagItems({name,role:'Player',bagReading:latest?.bagReading},true);
}
