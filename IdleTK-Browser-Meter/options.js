const damageOption=$('hideOverkill'),portraitOption=$('showPortraits');
damageOption.checked=hideOverkill;
$('damageBasis').hidden=!hideOverkill;
portraitOption.checked=localStorage.getItem('ledger-party-portraits')!=='false';
damageOption.onchange=()=>{
  localStorage.setItem(overkillPreference,String(damageOption.checked));
  // The archive has several page-local ranking caches. Only this archive document reloads.
  location.reload();
};
portraitOption.onchange=()=>localStorage.setItem('ledger-party-portraits',String(portraitOption.checked));
window.addEventListener('storage',event=>{
  if(event.key===overkillPreference||event.key===null)location.reload();
  else if(event.key==='ledger-party-portraits')portraitOption.checked=event.newValue!=='false';
});
async function showDamageCoverage(){
  if($('options').hidden)return;
  let hunts=0,complete=0,rows=0,known=0;
  await visitCompactEvidenceHunts(records=>{
    let missing=false;
    for(const row of records){
      rows++;
      const field=Number.isFinite(row.standardDamage)?'standardDamage':'damage';
      if(effectiveValue(row,field)!==null)known++;
      else missing=true;
    }
    hunts++;if(!missing)complete++;
  },{includeExcluded:true,effective:false});
  $('healthCoverage').textContent=complete.toLocaleString()+' of '+hunts.toLocaleString()+' hunts have a reading for every stored damage total. '+
    known.toLocaleString()+' of '+rows.toLocaleString()+' actor records can exclude overkill. Older positive totals need target HP from the original hit. A dash means that reading is unavailable.';
}
function refreshDamageCoverage(){showDamageCoverage().catch(()=>{$('healthCoverage').textContent='Could not read archived damage coverage.'})}
window.addEventListener('hashchange',refreshDamageCoverage);
refreshDamageCoverage();
