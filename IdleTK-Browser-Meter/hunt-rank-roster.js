const rankWeaponNames=new Map(tierCatalog.Weapon);

function rankWeapon(item){
  const key=item.trim().toLowerCase().replace(/\s+/g,'_');
  const match=/^((?:(?:il|ee|sam|sa)_san_|enchanted_)*)(.+?)(?:_(p+)|(\++))?$/.exec(key);
  if(!match)return {label:item};
  const [,edition,base,p,plus]=match;
  const title=s=>s.replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
  const label=title(edition)+(rankWeaponNames.get(base)||title(base))+(plus||'+'.repeat(p?.length||0));
  return {label,icon:rankWeaponNames.has(base)?base:null};
}

function rankElement(tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!=null)el.textContent=text;
  return el;
}

function rankMemberList(roster){
  if(!roster.length)return rankElement('p','rankEmpty','Party members were not recorded.');
  const list=rankElement('ul','rankRoster');
  list.setAttribute('aria-label','Party members, equipped weapons and total DPS');
  for(const member of roster){
    const item=rankElement('li','rankMember');
    const score=rankElement('span','rankMemberScore',Number.isFinite(member.dps)?member.dps.toLocaleString(undefined,{maximumFractionDigits:1})+' DPS':'DPS unavailable');
    const equipment=rankElement('div','rankEquipment');
    const weapons=member.items.filter(identifiedPartyWeapon).map(rankWeapon);
    for(const weapon of weapons){
      const entry=rankElement('span','rankWeapon');
      if(weapon.icon){
        const image=document.createElement('img');
        image.alt='';image.loading='lazy';image.src='weapon-icons/'+weapon.icon+'.png';
        entry.append(image);
      }
      entry.append(rankElement('span','',weapon.label));
      equipment.append(entry);
    }
    if(!weapons.length||weapons.length<member.items.length)equipment.append(rankElement('span','rankUnknown',
      weapons.length?'Partial weapon readings':'Weapon unrecorded'));
    item.append(rankElement('strong','rankName',member.name),score,equipment);
    list.append(item);
  }
  return list;
}
