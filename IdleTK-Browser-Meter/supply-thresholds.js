const supplyThresholdKey='ledger-consumable-hours';
const defaultSupplyThresholds=Object.freeze({lowHours:2,goodHours:24});

function validSupplyThresholds(value){
  return Number.isFinite(value?.lowHours)&&Number.isFinite(value.goodHours)&&
    value.lowHours>0&&value.goodHours>value.lowHours;
}
function readSupplyThresholds(){
  try{
    const saved=JSON.parse(localStorage.getItem(supplyThresholdKey));
    if(validSupplyThresholds(saved))return saved;
  }catch{/* Use the defaults if the stored preference cannot be read. */}
  return defaultSupplyThresholds;
}
function supplyLevel(ms,{lowHours,goodHours}){
  if(!Number.isFinite(ms)||ms<0)return '';
  const hours=ms/3600000;
  if(hours<lowHours)return 'Low';
  if(hours<goodHours)return 'Medium';
  return 'Good';
}

function bindSupplyThresholds(onSaved){
  const form=$('supplyOptions'),good=$('supplyGoodHours'),low=$('supplyLowHours'),status=$('supplySaveStatus');
  function validate(){
    const thresholds={lowHours:low.valueAsNumber,goodHours:good.valueAsNumber};
    low.setCustomValidity(thresholds.lowHours<=0?'Enter a low cutoff greater than zero.':'');
    good.setCustomValidity(thresholds.goodHours<=thresholds.lowHours?'The good cutoff must be higher than the low cutoff.':'');
    $('supplyMediumRange').textContent=validSupplyThresholds(thresholds)?
      'from '+thresholds.lowHours+' to under '+thresholds.goodHours+' hours':'between the two cutoffs';
    return thresholds;
  }
  function show(thresholds){
    good.value=thresholds.goodHours;
    low.value=thresholds.lowHours;
    status.textContent='';
    validate();
  }
  form.addEventListener('input',()=>{
    status.textContent='';
    validate();
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const thresholds=validate();
    if(!form.reportValidity())return;
    localStorage.setItem(supplyThresholdKey,JSON.stringify(thresholds));
    status.textContent='Thresholds saved.';
    onSaved(thresholds);
  });
  window.addEventListener('storage',event=>{
    if(event.key!==supplyThresholdKey&&event.key!==null)return;
    const thresholds=readSupplyThresholds();
    show(thresholds);onSaved(thresholds);
  });
  const refresh=()=>show(readSupplyThresholds());
  refresh();
  return refresh;
}
