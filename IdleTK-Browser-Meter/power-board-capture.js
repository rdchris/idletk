const boardEvents = new BroadcastChannel('idletk-power-board');
let activeBoardCapture;
async function capturePowerBoard(force = false) {
  if (!ready) throw Error('Connect the live meter to Sonia’s IdleTK tab to record the board.');
  if (activeBoardCapture) return activeBoardCapture;
  const session = generation;
  const tracker = 'globalThis[' + JSON.stringify(tag) + ']';
  async function read(expression) {
    if (!ready || generation !== session) throw Error('IdleTK disconnected during the board scan.');
    const reply = await cmd('Runtime.evaluate',{expression, returnByValue:true, awaitPromise:true});
    if (reply.exceptionDetails) {
      const message = reply.exceptionDetails.exception?.description?.split('\n')[0];
      throw Error(message?.replace(/^Error: /,'') || 'The game could not read the Power Board.');
    }
    return reply.result?.value;
  }
  async function collect() {
    const player = await read('(()=>{const p=' + tracker + '?.scene?.()?.player; return p && {name:p.name, veteran:p.veteran === true, available:typeof ' + tracker + '?.powerBoardPage === "function"};})()');
    if (player?.name?.toLowerCase() !== 'sonia') throw Error('Waiting for Sonia’s game client.');
    if (!player.available) throw Error('The Power Board reader is unavailable in this game build.');
    const ladder = player.veteran ? 'veteran' : 'normal';
    if (!force && await PowerHistory.day(ladder, PowerBoard.dayOf(Date.now()))) return;
    const board = await PowerBoard.capture(offset => read(tracker + '.powerBoardPage(' + offset + ')'));
    if (!ready || generation !== session || board.ladder !== ladder) throw Error('The game session changed. Refresh to try again.');
    await PowerHistory.save(board);
    boardEvents.postMessage({type:'saved', day:board.day, ladder:board.ladder});
    return board.day;
  }
  activeBoardCapture = navigator.locks.request('idletk-power-board-capture', collect)
    .finally(() => { activeBoardCapture = null; });
  return activeBoardCapture;
}
function checkDailyPowerBoard() {
  if (ready) capturePowerBoard().catch(error => boardEvents.postMessage({type:'failure', message:error.message}));
}
setInterval(checkDailyPowerBoard, 5 * 60 * 1000);
chrome.runtime?.onMessage?.addListener((message, sender, respond) => {
  if (!ready || message?.type !== 'refresh-power-board' || sender.id !== chrome.runtime.id) return;
  capturePowerBoard(true).then(day => respond({day}), error => respond({error:error.message}));
  return true;
});
