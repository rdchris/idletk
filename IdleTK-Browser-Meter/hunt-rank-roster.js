// Art availability is independent of whether a weapon has a DPS model.
const cataWeaponNames=new Map([
  ['goblins_club',"Goblin's Club"],['heavy_dragon_spear','Heavy Dragon Spear'],
  ['dragonclaw','Dragonclaw'],['trident','Trident'],['moon_sword','Moon Sword'],
  ['chillbane','Chillbane'],['dragon_tongue','Dragon Tongue'],
  ['blue_dragon_longsword','Blue Dragon Longsword'],['holy_sword','Holy Sword']
]);
const rankWeaponNames=new Map([...tierCatalog.Weapon,...cataWeaponNames]);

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
  // Show the bundled symbol immediately, then prefer the signed-in inventory sprite.
  if(cataWeaponNames.has(icon)){
    const image=lootIcon(null,icon);
    image.src='weapon-icons/'+icon+'.png';
    image.hidden=false;
    return image;
  }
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
