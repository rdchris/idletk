// Visual controls share their select's exact archived values, including weapon editions.
function drawEvidencePicker(id,kind,models){
  const select=$(id),root=$(id+'Tiles'),old=new Map([...root.children].map(button=>[button.value,button]));
  const focused=root.contains(document.activeElement)?document.activeElement.value:null;
  const tiles=[];
  for(const option of select.options){
    const value=option.value,name=option.text;
    const model=models?.get(value),profile=profiles.get(value);
    const item=kind==='weapon'&&value?rankWeapon(value):null;
    const label=item?.icon?item.label:name;
    const bagItems=kind==='actor'&&value.toLowerCase()==='sonia'?latestBagItems(value,profile,model):undefined;
    const key=[label,model?.portrait||profile?.portrait,model?.role||profile?.role,JSON.stringify(bagItems)];
    let button=old.get(value);
    if(!button||key.some((part,i)=>button.pickerKey[i]!==part)){
      button=document.createElement('button');button.type='button';button.value=value;button.pickerKey=key;
      button.className='evidenceTile';button.title=label;button.setAttribute('aria-label',label);
      if(kind==='actor'&&value){
        const avatar=memberAvatar({name:value,...model,bagItems,bagSource:'Last observed bag'},profile,48);
        button.append(avatar);
        const badge=avatar.querySelector('.soniaBag');
        if(badge)button.setAttribute('aria-description',badge.title);
      }
      if(kind==='weapon'&&value){
        const art=document.createElement('span');art.className='weaponArt';art.setAttribute('aria-hidden','true');
        art.textContent='?';
        if(item.icon){
          const img=document.createElement('img');img.alt='';img.loading='lazy';
          img.onerror=()=>art.replaceChildren('?');img.src='weapon-icons/'+item.icon+'.png';art.replaceChildren(img);
        }
        button.append(art);
      }
      const caption=document.createElement('span');caption.textContent=label;button.append(caption);
      button.onclick=()=>{
        if(select.value===value)return;
        select.value=value;
        for(const tile of root.children)tile.setAttribute('aria-pressed',String(tile===button));
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
    }
    button.setAttribute('aria-pressed',String(value===select.value));tiles.push(button);
  }
  if(tiles.length!==root.children.length||tiles.some((tile,i)=>tile!==root.children[i])){
    root.replaceChildren(...tiles);
    if(focused!==null)(tiles.find(tile=>tile.value===focused)||tiles[0])?.focus({preventScroll:true});
  }
}

function evidenceActor(row){
  return !!row.actor&&!['Ally','Unassigned'].includes(row.role)&&!['Troops','Spirits','Shared venom'].includes(row.actor);
}

function evidenceWeapons(select,values){
  options(select,list(values.filter(Boolean)).map(value=>[value,readableItem(value)]),'All weapons');
}
