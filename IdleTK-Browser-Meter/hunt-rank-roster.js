const rankWeaponNames=new Map(tierCatalog.Weapon);

function rankWeapon(item){
  const key=item.trim().toLowerCase().replace(/\s+/g,'_');
  const match=/^((?:(?:il|ee|sam|sa)_san_|enchanted_)*)(.+?)(?:_(p+)|(\++))?$/.exec(key);
  if(!match)return {label:item};
  const [,edition,base,p,plus]=match;
  const title=s=>s.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const name=rankWeaponNames.get(base)||title(base);
  const forge=plus||'+'.repeat(p?.length||0);
  const rank=[title(edition).trim(),forge].filter(Boolean).join(' ');
  return {label:title(edition)+name+forge,name,rank,base,icon:rankWeaponNames.has(base)?base:null};
}

// New relics can appear in captures before their art ships with the meter.
// Keep the edition in the label, and share one inventory lookup per weapon family.
function weaponImage(weapon,icon=weapon.icon){
  if(!icon)return lootIcon(null,weapon.base);
  const image=document.createElement('img');
  image.alt='';
  image.loading='lazy';
  image.onerror=()=>image.remove();
  image.src='weapon-icons/'+icon+'.png';
  return image;
}

function rankElement(tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!=null)el.textContent=text;
  return el;
}
