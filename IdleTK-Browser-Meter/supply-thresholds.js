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
