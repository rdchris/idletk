(() => {
  const panel = $('loadout-trials');
  const updateComparison = createCompositionComparison();
  let index, revision = 0;

  async function refresh() {
    if (panel.hidden) return;
    const version = revision;
    try {
      index ??= readRollingLoadouts(hideOverkill);
      const groups = await index;
      if (revision === version && !panel.hidden) updateComparison(groups);
    } catch {
      if (revision !== version) return;
      index = null;
      $('compositionStatus').hidden = false;
      $('compositionStatus').textContent = 'Composition samples could not be read.';
    }
  }
  const changes = new BroadcastChannel(partyCheckpointChannel);
  changes.onmessage = ({data}) => {
    if (!data?.finished && (!data?.changedHunts?.length || Object.hasOwn(data,'liveHunt'))) return;
    index = null; revision++;
    refresh();
  };
  window.addEventListener('damage-basis-change',()=>{index=null;revision++;refresh()});
  window.addEventListener('hashchange',refresh);
  refresh();
})();
