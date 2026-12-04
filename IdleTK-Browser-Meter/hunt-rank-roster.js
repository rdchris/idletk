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
  return {label:title(edition)+name+forge,name,rank,icon:rankWeaponNames.has(base)?base:null};
}

function rankElement(tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!=null)el.textContent=text;
  return el;
}
