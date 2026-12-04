function bindOverkillSwitch(input,onChange){
  const state=input.labels[0].querySelector('.overkillState');
  const widgetKeys=()=>Object.keys(localStorage).filter(key=>key.startsWith(widgetOverkillPrefix));
  function sync(){
    const effective=localStorage.getItem(overkillPreference)==='true';
    input.checked=!effective;
    input.indeterminate=widgetKeys().some(key=>(localStorage.getItem(key)==='true')!==effective);
    state.textContent=input.indeterminate?'Mixed':effective?'Off':'On';
    if(effective===hideOverkill)return;
    hideOverkill=effective;
    onChange();
  }
  input.addEventListener('change',()=>{
    const value=String(!input.checked);
    for(const key of widgetKeys())localStorage.setItem(key,value);
    localStorage.setItem(overkillPreference,value);
    sync();
  });
  window.addEventListener('storage',event=>{
    if(event.key===overkillPreference||event.key===null||event.key.startsWith(widgetOverkillPrefix))sync();
  });
  sync();
}
