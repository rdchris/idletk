(() => {
  if (window.top !== window) return;
  const button = document.createElement('button');
  button.className = 'settingsButton extensionUpdateButton';
  button.textContent = 'Update';
  button.setAttribute('aria-haspopup','dialog');
  document.getElementById('settingsShortcut').prepend(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'extensionUpdateDialog';
  dialog.setAttribute('aria-labelledby','betaTitle');
  dialog.innerHTML = `
    <h2 id="betaTitle">Beta updates</h2>
    <p id="betaStatus" role="status"></p>
    <p>Ask the person who invited you for the latest beta ZIP. Send them these versions if you need help.</p>
    <input readonly aria-label="Version information" style="width:100%">
    <button type="button" id="copyVersions">Copy versions</button>
    <ol>
      <li>Disconnect, wait for the save receipt and export a local backup in Settings.</li>
      <li>Close the meter. Extract the new ZIP over the same folder. Keep the same Chrome profile and do not remove the extension.</li>
      <li>Click Reload on the extension card in chrome://extensions. Reopen from the game tab and connect.</li>
    </ol>
    <form method="dialog"><button id="betaArchive" value="archive">Open archive</button> <button autofocus>Done</button></form>`;
  document.body.append(dialog);
  const versions = dialog.querySelector('input');
  const copy = dialog.querySelector('#copyVersions');
  const message = dialog.querySelector('#betaStatus');
  function show(build){
    const needed = button.classList.contains('unsupportedUpdate');
    message.textContent = needed ? 'This IdleTK build needs a companion update. Saved hunts remain on this device.' :
      'This beta uses manual updates. No account is required to update.';
    versions.value = 'Poet companion '+chrome.runtime.getManifest().version+' · IdleTK '+(build || 'unknown');
    copy.textContent = 'Copy versions';
    if(!dialog.open)dialog.showModal();
  }
  let unsupportedBuild;
  button.onclick = () => show(unsupportedBuild);
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(versions.value); copy.textContent='Copied' }
    catch { versions.select(); copy.textContent='Press Ctrl+C or ⌘C' }
  };
  dialog.querySelector('#betaArchive').onclick = () => {
    if(typeof selectView==='function')selectView('history');
    else navigateArchiveView('history');
  };
  window.addEventListener('idletk-unsupported-client',event=>{
    unsupportedBuild=event.detail?.clientBuild;
    button.classList.add('unsupportedUpdate');
    button.textContent='Update needed';
    show(unsupportedBuild);
  });
  window.addEventListener('idletk-capture-connected',()=>{
    unsupportedBuild=undefined;
    button.classList.remove('unsupportedUpdate');
    button.textContent='Update';
    dialog.close();
  });
})();
