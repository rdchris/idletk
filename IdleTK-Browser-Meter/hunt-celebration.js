const podiumBanner = $('recentPodium');
const podiumPlay = $('podiumPlay');
let podiumHunt = '', podiumInView = false, podiumNeedsGesture = false;
const podiumPending = new Set();

async function playPodiumChime(fromButton = false) {
  const id = podiumHunt;
  const visible = () => id && id === podiumHunt && podiumInView && !document.hidden &&
    !$('recent-hunts').hidden && !podiumBanner.hidden && !window.frameElement?.hidden;
  if (!visible() || podiumPending.has(id) || (podiumNeedsGesture && !fromButton)) return;
  const key = 'ledger-podium-chime:' + id;
  if (localStorage.getItem(key)) { podiumPlay.hidden = true; return; }
  podiumPending.add(id);
  try {
    // Archive tabs and the meter's archive frame share this lock and receipt.
    await navigator.locks.request(key, async () => {
      if (!visible() || localStorage.getItem(key)) return;
      const chime = new Audio('celebration/level-up.wav');
      chime.volume = 0.35;
      await chime.play();
      localStorage.setItem(key, '1');
    });
    if (id === podiumHunt) podiumPlay.hidden = true;
  } catch {
    if (id === podiumHunt) {
      podiumNeedsGesture = true;
      podiumPlay.hidden = false;
    }
  } finally {
    podiumPending.delete(id);
  }
}

podiumPlay.onclick = () => playPodiumChime(true);
new IntersectionObserver(([entry]) => {
  podiumInView = entry.isIntersecting;
  if (podiumInView) playPodiumChime();
}).observe(podiumBanner);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) playPodiumChime();
});

function hideRecentPodium() {
  podiumBanner.hidden = true;
  podiumPlay.hidden = true;
  podiumHunt = '';
}

function renderRecentPodium(run, rank, metric, weighted, includeCharms, scope) {
  const player = recentPartyPositions(run.roster)[0];
  if (podiumHunt !== run.id) {
    podiumHunt = run.id;
    podiumNeedsGesture = false;
    podiumPlay.hidden = true;
    const sprite = memberAvatar(player || {role:'Player'}, huntArchiveProfiles.get(player?.name), 'center', false);
    const scene = document.createElement('span');
    scene.className = 'podiumScene';
    scene.append(sprite);
    $('podiumArt').replaceChildren(scene);
  }
  const place = 'All-time #' + rank;
  const congrats = player?.name ? 'Congrats, ' + player.name + '!' : 'Congrats on your hunt!';
  const board = huntBoardMeasurements(run);
  const score = huntScore(includeCharms ? board : withoutRankCharms(board), metric, weighted);
  const parts = [meterNumber(score) + ' ' + rankMetricNames[metric] + (weighted ? ' per 1M player max mana' : '')];
  if (metric === 'xp' || metric === 'rate') parts.push(includeCharms ? 'With charms' : 'Without charms');
  parts.push(scope === 'cave' ? run.caveName : 'Across all caves');
  // Routine archive refreshes should leave the live announcement and artwork in place.
  for (const [id, value] of [['podiumPlace', place], ['podiumCongrats', congrats], ['podiumResult', parts.join(' · ')]]) {
    if ($(id).textContent !== value) $(id).textContent = value;
  }
  podiumBanner.dataset.rank = rank;
  podiumBanner.hidden = false;
  playPodiumChime();
}
