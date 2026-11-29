{
  const version = globalThis.chrome?.runtime?.getManifest?.()?.version;
  if (version) {
    document.getElementById('appVersion').textContent = 'v' + version;
    document.title += ' v' + version;
  }
}
