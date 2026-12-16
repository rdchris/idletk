const wayfareId='wayfare_poet';

function wayfareSetting(row){
  if(!(row.role==='Player'||(row.actor&&row.actor===row.player)||(!row.player&&row.actor?.toLowerCase()==='sonia'))||!row.control)return null;
  let control;
  try{control=JSON.parse(row.control)}catch{return null}
  if(!Array.isArray(control)||control.length!==3||!control.every(Array.isArray))return null;
  const auto=control[1].find(entry=>entry?.[0]===wayfareId);
  return {auto,control:[control[0],control[1].filter(entry=>entry?.[0]!==wayfareId),control[2]]};
}

function wayfareLabel({auto}){
  return auto?'Autocast on'+(auto[2]?' · spell rank '+auto[2]:''):'Autocast off';
}
