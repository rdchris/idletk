// node tools/dragon6/run.cjs <Ledger .ndjson backup or runs.json> <output.json> [settings.json]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function readRuns(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
  if (text.startsWith('[')) return JSON.parse(text);
  const [header, ...records] = text.split(/\r?\n/);
  if (JSON.parse(header).format !== 'idletk-archive') throw Error('Expected a Ledger archive backup.');
  return records.filter(line => line.trim()).map(line => JSON.parse(line))
    .filter(([store]) => store === 'runs').map(([, row]) => row);
}

async function main() {
  const [input, output, settingsFile] = process.argv.slice(2);
  if (!input || !output) throw Error('Supply the archive input and a JSON results path.');
  const rows = readRuns(input).filter(r => r.source === 'Capture' && r.hunt);
  rows.sort((a,b) => a.hunt.localeCompare(b.hunt));
  const c = vm.createContext({self: {}});
  const run = (source, filename) => vm.runInContext(source, c, {filename});
  c.importScripts = (...files) => {
    for (const name of files) {
      const dir = name.startsWith('dragon-') ? __dirname : path.resolve(__dirname, '../../IdleTK-Browser-Meter');
      run(fs.readFileSync(path.join(dir, name), 'utf8'), name);
    }
  };
  c.importScripts('dragon-worker.js');
  c.visitEvidenceIndex = async (index, range, visit) => rows.forEach(visit);
  const options = {...run('dragonAssumptions', 'defaults')};
  if (settingsFile) {
    const overrides = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    const fractions = new Set(['curse','wake','nonBoss','marked','quest']);
    for (const [k,v] of Object.entries(overrides)) {
      if (!Object.hasOwn(options,k) || !Number.isFinite(v) || v < 0 || (fractions.has(k) && v > 1) || (k === 'poolFactor' && v === 0))
        throw Error('Invalid assumption: '+k);
      options[k] = v;
    }
  }
  const formats = {}, policies = [], captured = new Set();
  for (const r of rows) if (c.identifiedPartyWeapon(r.weapon)) captured.add(c.tierFamily(r.weapon));
  const result = {options, capturedWeapons:[...captured].sort(), weaponNames:run('Object.fromEntries(tierCatalog.Weapon)','names'),
    weaponEffects:run('weaponData','effects'), formats, policies};
  await c.runDragonStudy({...options, fullField:true}, m => {
    const f = m.size ? formats[m.size] ||= {} : null;
    switch (m.type) {
      case 'profile': f.profile=m; break;
      case 'empty': f.empty=true; break;
      case 'round':
        console.log(m.size+'-person round '+m.round+' | '+m.steps.at(-1).kept+' left | '+Math.round(m.best[0].score)+' leading DPS');
        if (m.done) { f.rounds=m.steps; f.finalists=m.best.map(b=>b.id); }
        break;
      case 'gear': f.gear=m; break;
      case 'builds': f.builds=m.builds; break;
      case 'lineups': f.lineups=m.lineups; f.soniaBaseline=m.leaderDps; break;
      case 'priorities': result.priorityEvidence=m; break;
      case 'policy': policies.push({group:m.group, scores:m.scores}); break;
    }
  });
  fs.writeFileSync(output, JSON.stringify(result));
}
main().catch(e => {console.error(e.message); process.exitCode=1;});
