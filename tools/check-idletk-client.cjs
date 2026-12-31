// No browser, dialogs or redirects. Never evaluate the downloaded game code.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash} = require('node:crypto');

async function download() {
  const {IDLETK_USER:user, IDLETK_PASSWORD:password} = process.env;
  const headers = {};
  if (user && password) headers.Authorization = 'Basic ' + Buffer.from(user + ':' + password).toString('base64');
  const response = await fetch('https://play.idletk.com/app.min.js', {
    headers, redirect:'error', signal:AbortSignal.timeout(30000), cache:'no-store'
  });
  if (response.status === 401) throw Error('IdleTK requires IDLETK_USER and IDLETK_PASSWORD for unattended checks.');
  if (!response.ok) throw Error('IdleTK HTTP ' + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.includes('recordDamage(') || !data.includes('_fireKitMove(')) throw Error('Unexpected client response.');
  return data;
}

async function main() {
  const file = process.argv[2];
  const data = file ? fs.readFileSync(file) : await download();
  const digest = createHash('sha256').update(data).digest('hex');
  const context = vm.createContext({source:data.toString('utf8'),setInterval(){},window:{addEventListener(){}}});
  for (const name of ['client-bindings','client-builds','model','support','hunt-insights','mob-debuffs','hunt-capture']) {
    const script = path.join(__dirname,'..','IdleTK-Browser-Meter',name+'.js');
    vm.runInContext(fs.readFileSync(script,'utf8'),context);
  }
  const current = vm.runInContext('currentClientBuild',context) === 'sha256:'+digest;
  console.log(file ? 'Local file' : 'Live download', digest, current ? 'current' : 'different from current');
  if (!file && !current) {
    const candidate = path.resolve(__dirname,'../..','client-'+digest+'.js');
    if (!fs.existsSync(candidate)) fs.writeFileSync(candidate,data,{flag:'wx'});
    console.log('Candidate outside the repository:',candidate);
  }
  const sites = vm.runInContext(`
    const profile=clientProfile(null,source);
    // Trace locations can still match when an equipment helper has been renamed.
    const passiveNames=new Set(clientBindingPatterns.Bm.map(pattern=>uniqueClientBinding(source,pattern)).filter(Boolean));
    if(passiveNames.size!==1||!passiveNames.has(profile.code('Bm','room-ready')))
      throw Error('Cannot verify the passive weapon lookup used for roster and portrait capture.');
    const extra=[...supportSites,...attributionSites(source,profile),...weaponDebuffSites(source),
      ...insightSites(source),...weaponObservationSites,killXpProbe,sceneProbe,roomProbe];
    layout(source,true,extra,profile).sites.length
  `,context);
  console.log('Validated capture sites:',sites);
}
main().catch(error=>{console.error(error.message);process.exitCode=1});
