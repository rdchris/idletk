// Read the source recorded on each hit so loadout changes cannot relabel old damage.
const damageItemNames = new Map(tierCatalog.Weapon);
const damageSkillNames = new Map(tierCatalog.Skill);
// The support credit already uses this name for the same skill.
damageSkillNames.set('wind_master_poet', 'Wind Master');
const passiveDamage = new Map([['Cleave', 'ghalebs_sword'], ['Radiance', 'life_lance'], ['Leaf charge', 'spectral_leaf']]);

function damageSource(label) {
  const match = /^(Weapon support · |Weapon · |proc:)(.+)$/.exec(label);
  const item = match ? match[2].replaceAll(' ', '_') : passiveDamage.get(label) || (typeof tierPassives!=='undefined' && Object.hasOwn(tierPassives,label) ? tierPassives[label] : null);
  if (item) return {
    kind: 'weapon', name: damageItemNames.get(item) || readableItem(item),
    support: match?.[1] === 'Weapon support · '
  };
  if(label.startsWith('Skill support · '))return {kind:'skill',name:label.slice('Skill support · '.length),support:true};
  const skill = damageSkillNames.get(label);
  return skill ? {kind: 'skill', name: skill, support: false} : null;
}

function summarizeSources(rows, kind) {
  const sources = new Map();
  for (const row of rows) {
    if (!(row.damage > 0) && !Number.isNaN(row.damage)) continue;
    const source = damageSource(row.skill);
    if (source?.kind !== kind) continue;
    let entry = sources.get(source.name);
    if (!entry) {
      entry = {name: source.name, damage: 0, direct: 0, support: 0, hits: 0};
      sources.set(source.name, entry);
    }
    entry.damage += row.damage;
    entry[source.support ? 'support' : 'direct'] += row.damage;
    entry.hits += row.hits || 0;
  }
  return [...sources.values()];
}

const memberHitReadings = new WeakMap();
function memberHitReading(rows) {
  if (memberHitReadings.has(rows)) return memberHitReadings.get(rows);
  let damage = 0, hits = 0, peak = 0;
  for (const row of rows) {
    if (!row.hits) continue;
    hits += row.hits;
    // These are the character's own hits, including credit transferred to other members.
    damage += row.rawDamage ?? NaN;
    peak = Math.max(peak, row.hitPeak ?? NaN);
  }
  const result = {damage, hits, average: hits ? damage / hits : null, peak: hits ? peak : null};
  memberHitReadings.set(rows, result);
  return result;
}

function damageShare(amount, total) {
  return Number.isFinite(amount) && Number.isFinite(total) && total > 0
    ? effectPercent.format(amount / total) : '—';
}

const memberTableRows = new WeakMap();
function renderMemberTable(root, rows, headers, readings, emptyMessage) {
  if (!root.parentElement.open || memberTableRows.get(root) === rows) return;
  memberTableRows.set(root, rows);
  const focused = document.activeElement;
  const column = root.contains(focused) ? focused.closest('th')?.cellIndex : undefined;
  root.replaceChildren();
  const values = readings();
  if (values.length) {
    metricTable(root, headers, values);
    if (column !== undefined) root.querySelector('table').tHead.rows[0].cells[column]
      .querySelector('button')?.focus({preventScroll: true});
  } else root.textContent = emptyMessage;
}

function renderMemberBreakdowns(rows, total, support) {
  const number = value => Number.isFinite(value) ? value : '—';
  renderMemberTable($('memberSupport'), rows, ['Effect', 'Support damage', 'Share of support'], () => {
    const sources = group(rows.filter(row => supportDamageForRow(row) !== 0), 'skill');
    sources.sort((a,b) => compareValues(a.supportDamage,b.supportDamage,true) || a.name.localeCompare(b.name));
    return sources.map(({name,supportDamage}) => [damageSource(name)?.name || name,
      number(supportDamage), damageShare(supportDamage, support)]);
  }, 'No support damage recorded on this damage basis.');
  renderMemberTable($('memberTargets'), rows, ['Target', 'Total damage', 'Personal', 'Support', 'Share', 'Hits'], () =>
    group(rows.map(row => ({...row,target:row.target || 'Unreported target'})), 'target')
      .map(({name,damage,supportDamage,hits}) => [name, number(damage),
        number(Number.isFinite(supportDamage) ? damage - supportDamage : null), number(supportDamage),
        damageShare(damage, total), hits]), 'No targets recorded for this character.');
}

function mountDamageViews(host, refresh, formatNumber, {activeKind}={}) {
  const panels = ['weapon', 'skill'].map(kind => {
    const weapon = kind === 'weapon';
    const label = weapon ? 'Weapon damage' : 'Skill damage';
    const panel = document.createElement(activeKind ? 'div' : 'details');
    if (!activeKind) {
      const summary = document.createElement('summary');
      summary.textContent = label;
      panel.append(summary);
      panel.ontoggle = () => { if (panel.open) refresh(); };
    }
    const note = document.createElement('p');
    note.textContent = weapon
      ? 'Direct hits and estimated extra damage from tracked weapon effects, including armor changes. Both are included in party damage.'
      : 'Named skills and the extra damage credited to their tracked support effects.';
    const wrap = document.createElement('div');
    wrap.className = 'tablewrap';
    const table = document.createElement('table');
    table.setAttribute('aria-label', label);
    const head = table.createTHead().insertRow(), body = table.createTBody();
    const columns = [[kind, 'name'], ['DPS', 'dps'], ['Damage', 'damage'], ['Personal', 'direct'],
      ['Support', 'support'], ['Party share', 'share'], ['Hits', 'hits']];
    let sort = 'damage', direction = -1;
    let lastRows, lastSort, lastDirection, lastAnalysis, lastActor, dpsCells=[];
    for (const [title, key] of columns) {
      const th = document.createElement('th'), button = document.createElement('button');
      th.scope = 'col';
      button.type = 'button';
      button.textContent = title[0].toUpperCase() + title.slice(1);
      button.onclick = () => {
        direction = sort === key ? -direction : key === 'name' ? 1 : -1;
        sort = key;
        refresh();
      };
      th.append(button);
      head.append(th);
    }
    wrap.append(table);
    panel.append(note, wrap);
    const activations=document.createElement('div');
    if(weapon){activations.className='tablewrap';panel.append(activations)}
    host.append(panel);
    return (rows, ms, total, analysis, analysisRevision, actor) => {
      if (activeKind) panel.hidden = activeKind() !== kind;
      if (activeKind ? panel.hidden : !panel.open) return;
      const scopeChanged=lastActor!==actor;
      if(scopeChanged){
        const shareColumn=columns.findIndex(([,key])=>key==='share');
        head.cells[shareColumn].firstChild.textContent=actor?'Member share':'Party share';
      }
      lastActor=actor;
      if(weapon && analysis && (scopeChanged||lastAnalysis!==analysisRevision)){
        lastAnalysis=analysisRevision;
        activations.replaceChildren();
        renderActivationSamples(activations,analysis);
      }
      const showDps = (node, damage) => {
        const value = ms > 0 && Number.isFinite(damage) ? damage * 1000 / ms : null;
        const label = value == null ? '—' : formatNumber(value);
        const title = value == null ? '' : Math.round(value).toLocaleString();
        if(node.textContent!==label)node.textContent=label;
        if(node.title!==title)node.title=title;
      };
      if(!scopeChanged && lastRows===rows && lastSort===sort && lastDirection===direction){
        for(const [cell,damage] of dpsCells)showDps(cell,damage);
        return;
      }
      lastRows=rows;lastSort=sort;lastDirection=direction;dpsCells=[];
      const entries = summarizeSources(rows, kind);
      for (const entry of entries) {
        entry.share = Number.isFinite(total) && Number.isFinite(entry.damage) ? (total > 0 ? 100 * entry.damage / total : 0) : null;
      }
      const sortValue=sort==='dps'?'damage':sort;
      const valueFor = entry => sort==='name'||Number.isFinite(entry[sortValue]) ? entry[sortValue] : null;
      entries.sort((a,b) => compareValues(valueFor(a),valueFor(b),direction===-1) || a.name.localeCompare(b.name));
      columns.forEach(([,key], i) => {
        const th = head.cells[i];
        if (key === sort) th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
      });
      const content = document.createDocumentFragment();
      for (const entry of entries) {
        const tr = document.createElement('tr');
        for (const [,key] of columns) {
          const value = entry[key];
          const td = tr.insertCell();
          if(key==='dps'){dpsCells.push([td,entry.damage]);showDps(td,entry.damage);continue}
          td.textContent = key === 'name' ? value : !Number.isFinite(value) ? '—' : key === 'share' ? value.toFixed(1)+'%' : formatNumber(value);
          if (Number.isFinite(value) && key !== 'share') td.title = Math.round(value).toLocaleString();
        }
        content.append(tr);
      }
      if (!entries.length) {
        const tr = document.createElement('tr'), td = tr.insertCell();
        td.colSpan = columns.length;
        td.className = 'empty';
        td.textContent = 'No attributed ' + kind + ' damage in this hunt.';
        content.append(tr);
      }
      body.replaceChildren(content);
    };
  });
  return (rows, ms, total, analysis, revision, actor='') => {
    for(const render of panels)render(rows,ms,total,analysis,revision,actor);
  };
}
