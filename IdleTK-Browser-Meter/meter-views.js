const viewBar=document.querySelector('.libraryBar');
const archiveFrame=$('archiveView');
const viewButtons=[...viewBar.querySelectorAll('[data-view]')];
const availableViews=new Set(viewButtons.map(button=>button.dataset.view));

const viewSelect=$('viewSelect');
viewSelect.replaceChildren(...viewButtons.map(button=>new Option(button.textContent,button.dataset.view)));
viewSelect.onchange=()=>selectView(viewSelect.value);

function markView(view){
  viewSelect.value=view;
  for(const button of viewButtons){
    if(button.dataset.view===view)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}
function selectView(view){
  if(!availableViews.has(view))return;
  const live=view==='live';
  $('liveView').hidden=!live;
  const buffs=view==='buffs';
  $('buffView').hidden=!buffs;
  archiveFrame.hidden=live||buffs;
  document.body.classList.toggle('browsing',!live);
  const skip=document.querySelector('.skip');
  skip.href=live?'#main':'#archiveView';
  skip.textContent=live?'Skip to combat data':'Skip to research';
  markView(view);
  if(buffs){
    const picker=$('buffHunt'),chosen=picker.value;
    picker.replaceChildren(new Option('Current hunt',''),...saved.map(h=>new Option(h.name,h.id)));picker.value=chosen;
    skip.href='#buffView';skip.textContent='Skip to buff contribution';renderLiveBuffs(true);return}
  if(live){updated=true;draw(true);return}
  const url='archive.html#'+view;
  if(archiveFrame.contentWindow.location.hash!=='#'+view)archiveFrame.src=url;
}
for(const button of viewButtons)button.onclick=()=>selectView(button.dataset.view);
window.addEventListener('message',event=>{
  if(event.source!==archiveFrame.contentWindow||event.origin!==location.origin||archiveFrame.hidden)return;
  if(event.data?.type==='archive-view'&&availableViews.has(event.data.view))markView(event.data.view);
});

function updateHuntClock(){
  if(ready&&activeCave==='')status('Connected · waiting for the next cave');
  else if(ready&&context)status('Live · '+(activeCave?activeCave.replaceAll('_',' ')+' · ':'')+(roomNames.get(context.split('|')[0])||context.split('|').filter(Boolean).join(' · ')));
  const clock=$('huntClock');
  const reading=ready&&activeCave?duration(elapsed()):'—';
  if(clock.textContent!==reading)clock.textContent=reading;
}
setInterval(updateHuntClock,1000);
updateHuntClock();

let buffRevision=-1,buffSecond=-1;
function renderLiveBuffs(force=false){
  if(document.hidden||$('buffView').hidden)return;
  const second=Math.floor(elapsed()/1000);
  if(!force&&buffSecond===second)return;
  if(!force&&buffRevision===revision&&!ready)return;
  // Keep a keyboard or pointer selection stable while the reader inspects a cast.
  if(!force&&$('buffContent').contains(document.activeElement))return;
  buffSecond=second;buffRevision=revision;
  const snapshot=saved.find(h=>h.id===$('buffHunt').value);
  if(snapshot&&!force)return;
  renderBuffs($('buffContent'),snapshot?Object.entries(snapshot.analysis||{}):huntAnalysis,snapshot?snapshot.elapsed:elapsed());
}
$('buffHunt').onchange=()=>{delete $('buffContent').dataset.page;renderLiveBuffs(true)};
setInterval(renderLiveBuffs,1000);
