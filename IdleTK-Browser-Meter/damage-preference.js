const damagePages=new Set(['live','history','recent-hunts','leaderboard','cave-rankings',
  'weapon-records','weapon-data','simulator','records','recruit-power-rankings','hunt-power-rankings','group-power-rankings','tiers']);
const viewUsesDamage=view=>damagePages.has(view);

function bindOverkillSwitch(input,onChange,selects=[]){
  const state=input.labels[0].querySelector('.overkillState');
  function sync(){
    const effective=localStorage.getItem(overkillPreference)==='true';
    input.checked=!effective;
    state.textContent=effective?'Off':'On';
    for(const select of selects)select.value=effective?'without':'with';
    if(effective===hideOverkill)return;
    hideOverkill=effective;
    onChange();
  }
  function change(effective){
    localStorage.setItem(overkillPreference,String(effective));
    sync();
  }
  input.addEventListener('change',()=>change(!input.checked));
  for(const select of selects)select.addEventListener('change',()=>change(select.value==='without'));
  window.addEventListener('storage',event=>{
    if(event.key===overkillPreference||event.key===null)sync();
  });
  sync();
}
