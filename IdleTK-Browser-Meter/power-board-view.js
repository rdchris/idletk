(() => {
  const el = id => document.getElementById(id);
  const boardDay = el('powerDay'), baseline = el('powerBaseline'), ladder = el('powerLadder');
  const status = el('powerStatus'), sync = el('powerRefresh'), content = el('powerResults');
  const events = new BroadcastChannel('idletk-power-board');
  let dates = [], loadId = 0, viewId = 0;
  const visible = () => location.hash === '#leaderboard/power';
  function xp(value) {
    if (value == null) return '—';
    const units = [[1e18,'Qi'],[1e15,'Qa'],[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']];
    const [unit, suffix] = units.find(([size]) => Math.abs(value) >= size) || [1,''];
    return (value / unit).toLocaleString(undefined,{maximumFractionDigits:2}) + (suffix ? ' ' + suffix : '');
  }
  const rate = n => n.toLocaleString(undefined,{maximumFractionDigits:2});
  const signed = (n, format = rate) => n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + format(Math.abs(n));
  const rank = n => n ? '#' + n : 'Unlisted';
  function selectOptions(select, items, preferred) {
    select.replaceChildren(...items.map(([key,label]) => new Option(label,key)));
    if (items.some(([key]) => key === preferred)) select.value = preferred;
    select.disabled = items.length < 2;
  }
  function drawTrend(selected, currentDay) {
    const canvas = el('powerTrend'), cutoff = Date.parse(currentDay) - 29 * 86400000;
    const points = selected.filter(d => Date.parse(d.day) >= cutoff && d.day <= currentDay && d.ownRank).reverse();
    canvas.hidden = points.length < 2;
    if (canvas.hidden) return;
    const scale = window.devicePixelRatio || 1, width = Math.max(230,canvas.clientWidth), height = 96;
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d'); ctx.scale(scale,scale);
    const ranks = points.map(p => p.ownRank), top = Math.min(...ranks), bottom = Math.max(...ranks);
    const start = Date.parse(points[0].day), end = Date.parse(points.at(-1).day);
    const x = d => 40 + (Date.parse(d.day)-start)/(end-start)*(width-56);
    const y = d => top === bottom ? 38 : 12 + (d.ownRank-top)/(bottom-top)*49;
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#dfd4bd'; ctx.fillText(rank(top),2,top === bottom ? 42 : 16);
    if (top !== bottom) ctx.fillText(rank(bottom),2,65);
    ctx.fillText(points[0].day.slice(5),39,88); ctx.textAlign='right'; ctx.fillText(points.at(-1).day.slice(5),width-8,88);
    ctx.strokeStyle='#edc777'; ctx.lineWidth=2; ctx.beginPath();
    points.forEach((d,i) => i ? ctx.lineTo(x(d),y(d)) : ctx.moveTo(x(d),y(d))); ctx.stroke();
    ctx.fillStyle='#ffe0a1';
    for (const d of points) {ctx.beginPath();ctx.arc(x(d),y(d),3,0,2*Math.PI);ctx.fill();}
    canvas.setAttribute('aria-label','Sonia’s rank history: ' + points.map(d => d.day + ' ' + rank(d.ownRank)).join(', '));
  }
  function card(id, value, detail) {
    const box = el(id); box.querySelector('strong').textContent=value; box.querySelector('small').textContent=detail;
  }
  async function render() {
    const token = ++viewId;
    const days = dates.filter(d => d.ladder === ladder.value);
    const day = boardDay.value, prior = baseline.value;
    if (!day) {content.hidden=true; return;}
    const [now, old] = await Promise.all([PowerHistory.board(ladder.value,day),
      prior ? PowerHistory.board(ladder.value,prior) : null]);
    if (token !== viewId || !now) return;
    const result = PowerBoard.compare(now,old);
    const dayChange = old?.ownRank && now.ownRank ? old.ownRank - now.ownRank : null;
    const best = field => result.rows.reduce((best,row) => row[field] > 0 && (!best || row[field] > best[field]) ? row : best,null);
    const climber=best('places'), fastest=best('pace');
    card('powerStanding',rank(now.ownRank),dayChange == null ? 'All classes' : signed(dayChange) + ' places since ' + prior);
    card('powerExperience',xp(result.own?.score),result.own?.change == null ? 'Lifetime XP' : signed(result.own.change,xp) + ' XP since ' + prior);
    card('powerClimber',climber?.name || '—',climber ? signed(climber.places) + ' places/day' : old ? 'No matched player climbed' : 'Awaiting a comparison');
    card('powerFastest',fastest?.name || '—',fastest ? signed(fastest.pace,xp) + ' XP/day' : old ? 'No matched player gained XP' : 'Awaiting a comparison');
    const stamp = new Date(now.at).toLocaleString('en-US',{timeZone:'America/Chicago',dateStyle:'medium',timeStyle:'short'});
    el('powerStamp').textContent = 'Recorded ' + stamp + ' Central · ' + now.rows.length.toLocaleString() + ' ranked characters' +
      (now.total > now.rows.length ? ' of '+now.total.toLocaleString() : '') +
      (old ? ' · Rates over ' + rate(result.days * 24) + ' hours.' : ' · Daily movement appears after a second recorded day.');
    const body = el('powerRows'), fragment=document.createDocumentFragment(), query=el('powerFind').value.trim().toLowerCase();
    const rows = result.rows.filter(r => !query || r.name.toLowerCase().includes(query));
    for (const r of rows) {
      const tr=document.createElement('tr');
      if (r.self) tr.className='powerSelf';
      function cell(label, value, tone = false) {
        const td=tr.insertCell(); td.textContent=label;
        td.dataset.sortValue = value ?? '-';
        if (typeof value === 'number') td.title=value.toLocaleString(undefined,{maximumFractionDigits:3});
        if (tone && value) td.className=value > 0 ? 'powerUp' : 'powerDown';
        return td;
      }
      cell(rank(r.rank),r.rank);
      const hero=cell(r.name,r.name), tag=document.createElement('small');
      tag.textContent=[r.self ? 'You' : '',r.role,r.status].filter(Boolean).join(' · '); hero.append(tag);
      cell(xp(r.score),r.score); cell(signed(r.climb),r.climb,true); cell(signed(r.places),r.places,true);
      cell(signed(r.change,xp),r.change,true); cell(signed(r.pace,xp),r.pace,true);
      cell(r.self ? '—' : signed(r.gap,xp),r.self ? null : r.gap);
      cell(r.self ? '—' : signed(r.gained,xp),r.self ? null : r.gained,!r.self);
      fragment.append(tr);
    }
    body.replaceChildren(fragment); el('powerNoMatches').hidden=rows.length>0;
    // Reapply the existing column order without replacing its keyboard-focusable header.
    const order=ledgerOrders.get('power-board');
    if (order) {
      const col=order.col;
      const sorted=[...body.rows].sort((a,b) => compareValues(sortableValue(a.cells[col].dataset.sortValue),sortableValue(b.cells[col].dataset.sortValue),order.desc));
      body.append(...sorted);
    }
    const left = el('powerLeft');
    left.hidden = !result.left.length;
    if (!left.hidden) {
      left.querySelector('summary').textContent='Previously ranked · ' + result.left.length;
      left.querySelector('p').textContent=result.left.map(r => r.name+' (was '+rank(r.rank)+')').join(', ');
    }
    content.hidden=false;
    drawTrend(days,day);
  }
  function updateBaseline(preferred) {
    const prior=dates.filter(d => d.ladder === ladder.value && d.day < boardDay.value);
    selectOptions(baseline,prior.length ? prior.map(d => [d.day,d.day]) : [['','First reading']],preferred);
    return render();
  }
  function updateDays(preferred, prior) {
    const days=dates.filter(d => d.ladder === ladder.value);
    selectOptions(boardDay,days.map(d => [d.day,d.day+'  ·  '+rank(d.ownRank)]),preferred);
    return updateBaseline(prior);
  }
  async function load(followLatest=false) {
    const token=++loadId, latest=dates.find(d => d.ladder===ladder.value)?.day;
    const saved=await PowerHistory.days();
    if (token!==loadId) return;
    dates=saved.sort((a,b) => b.day.localeCompare(a.day));
    const ladders=[...new Set(dates.map(d => d.ladder))];
    selectOptions(ladder,ladders.map(l => [l,l==='veteran'?'Veteran':'Normal']),ladder.value);
    el('powerFilters').hidden=!dates.length;
    if (!dates.length) {content.hidden=true;status.textContent='Connect the live meter to Sonia’s game to save your first daily reading.'; return;}
    status.textContent='';
    const retain=!followLatest && latest===boardDay.value ? '' : boardDay.value;
    await updateDays(followLatest ? '' : retain,retain && !followLatest ? baseline.value : '');
  }
  function report(error) {status.textContent=error.message;}
  function onView() {if(visible()) load().catch(report);}
  window.addEventListener('hashchange',onView);
  ladder.onchange=() => updateDays().catch(report);
  boardDay.onchange=() => updateBaseline().catch(report);
  baseline.onchange=el('powerFind').oninput=() => render().catch(report);
  events.onmessage=({data}) => {
    if(!visible()) return;
    if(data?.type==='saved') load().catch(report);
    else if(data?.type==='failure') status.textContent=data.message;
  };
  sync.onclick=async () => {
    sync.disabled=true; status.textContent='Reading the top 100 from Sonia’s game…';
    try {
      if (window.parent!==window && typeof parent.capturePowerBoard==='function') await parent.capturePowerBoard(true);
      else {
        const response=await chrome.runtime.sendMessage({type:'refresh-power-board'}).catch(() => null);
        if (!response || response.error) throw Error(response?.error || 'Connect the live meter to Sonia’s IdleTK tab, then refresh.');
      }
      await load(true); status.textContent='Saved the latest reading.';
    } catch(e) {report(e);} finally {sync.disabled=false;}
  };
  sortableTable(el('powerTable'),{key:'power-board',initial:{col:0,desc:false},descending:[2,3,4,5,6,7,8]});
  onView();
})();
