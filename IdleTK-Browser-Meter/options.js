const overkillMode=$('overkillMode');
overkillMode.value=hideOverkill?'exclude':'include';
// Archive rankings initialize their damage-basis caches when this document loads.
overkillMode.onchange=()=>{
  localStorage.setItem(overkillPreference,String(overkillMode.value==='exclude'));
  history.replaceState({...history.state,focusOverkill:true},'');
  location.reload();
};
if(history.state?.focusOverkill){
  const restoredState={...history.state};
  delete restoredState.focusOverkill;
  history.replaceState(restoredState,'');
  overkillMode.focus({preventScroll:true});
}
const portraitOption=$('showPortraits');
portraitOption.checked=localStorage.getItem('ledger-party-portraits')!=='false';
portraitOption.onchange=()=>localStorage.setItem('ledger-party-portraits',String(portraitOption.checked));
const supplyForm=$('supplyOptions'),goodHoursInput=$('supplyGoodHours'),lowHoursInput=$('supplyLowHours');
function updateSupplyRange(){
  const goodHours=goodHoursInput.valueAsNumber,lowHours=lowHoursInput.valueAsNumber;
  lowHoursInput.setCustomValidity(lowHours<=0?'Enter a low cutoff greater than zero.':'');
  goodHoursInput.setCustomValidity(goodHours<=lowHours?'The good cutoff must be higher than the low cutoff.':'');
  $('supplyMediumRange').textContent=validSupplyThresholds({lowHours,goodHours})?
    'from '+lowHours+' to under '+goodHours+' hours':'between the two cutoffs';
}
function showSupplyThresholds(){
  const saved=readSupplyThresholds();
  goodHoursInput.value=saved.goodHours;
  lowHoursInput.value=saved.lowHours;
  updateSupplyRange();
}
showSupplyThresholds();
supplyForm.oninput=()=>{
  $('supplySaveStatus').textContent='';
  updateSupplyRange();
};
supplyForm.onsubmit=event=>{
  event.preventDefault();
  updateSupplyRange();
  if(!supplyForm.reportValidity())return;
  const thresholds={lowHours:lowHoursInput.valueAsNumber,goodHours:goodHoursInput.valueAsNumber};
  localStorage.setItem(supplyThresholdKey,JSON.stringify(thresholds));
  $('supplySaveStatus').textContent='Thresholds saved.';
};
window.addEventListener('storage',event=>{
  if(event.key===overkillPreference||event.key===null)location.reload();
  else if(event.key===supplyThresholdKey){
    showSupplyThresholds();
    $('supplySaveStatus').textContent='';
  }else if(event.key==='ledger-party-portraits')portraitOption.checked=event.newValue!=='false';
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
