function bindOverkillSwitch(input,onChange){
  const state=input.labels[0].querySelector('.overkillState');
  function sync(){
    const effective=localStorage.getItem(overkillPreference)==='true';
    input.checked=!effective;
    state.textContent=effective?'Off':'On';
    if(effective===hideOverkill)return;
    hideOverkill=effective;
    onChange();
  }
  input.addEventListener('change',()=>{
    localStorage.setItem(overkillPreference,String(!input.checked));
    sync();
  });
  window.addEventListener('storage',event=>{
    if(event.key===overkillPreference||event.key===null)sync();
  });
  sync();
}
