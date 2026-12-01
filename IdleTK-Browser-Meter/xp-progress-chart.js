const xpProgressChartDay = 86400000;
const xpProgressChartColors = ['#216755', '#923b27', '#315b91', '#6c4383', '#7c5919', '#925067', '#3e6126', '#355c61'];

function xpProgressChartSeries(rows, labels, labelFor) {
  const series = new Map();
  for (const row of rows) {
    const {day, rate, estimated} = row;
    if (!Number.isFinite(rate)) continue;
    const label = labelFor(row);
    if (!series.has(label)) series.set(label, []);
    series.get(label).push({day: Date.parse(day), rate, estimated});
  }
  return labels.flatMap((label, i) => series.has(label) ? [{
    label, points: series.get(label),
    color: xpProgressChartColors[i] ?? 'hsl(' + (i * 137.5 % 360) + ' 55% 30%)'
  }] : []);
}

function xpProgressRateScale(low, high) {
  const span = Math.max(high - low, high * .04, 1);
  const unit = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].find(size => size * unit >= span / 4) * unit;
  const first = Math.max(0, Math.floor((low - span * .06) / step));
  const last = Math.ceil((high + span * .06) / step);
  return Array.from({length: last - first + 1}, (_, i) => (first + i) * step);
}

function drawXpProgressChart(canvas, series) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height || !series.length) return null;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '12px system-ui, sans-serif';

  let firstDay = Infinity, lastDay = -Infinity, low = Infinity, high = 0;
  for (const {points} of series) {
    for (const {day, rate} of points) {
      firstDay = Math.min(firstDay, day);
      lastDay = Math.max(lastDay, day);
      low = Math.min(low, rate);
      high = Math.max(high, rate);
    }
  }
  const ticks = xpProgressRateScale(low, high);
  const yLabels = ticks.map(archiveNumber);
  const firstYear = new Date(firstDay).getUTCFullYear(), lastYear = new Date(lastDay).getUTCFullYear();
  const dateLabel = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: firstYear === lastYear ? undefined : '2-digit', timeZone: 'UTC'
  });
  const right = width - Math.ceil(ctx.measureText(dateLabel.format(lastDay)).width / 2) - 8;
  const left = Math.ceil(Math.max(...yLabels.map(label => ctx.measureText(label).width))) + 15;
  const top = 29, bottom = height - 28, days = (lastDay - firstDay) / xpProgressChartDay;
  const x = day => days ? left + (day - firstDay) / (lastDay - firstDay) * (right - left) : (left + right) / 2;
  const y = rate => bottom - (rate - ticks[0]) / (ticks.at(-1) - ticks[0]) * (bottom - top);

  ctx.strokeStyle = '#bba482';
  ctx.fillStyle = '#57422c';
  ctx.textAlign = 'left';
  ctx.fillText('XP/hour', 9, 17);
  ctx.textAlign = 'right';
  ticks.forEach((tick, i) => {
    const position = y(tick);
    ctx.beginPath();
    ctx.moveTo(left, position);
    ctx.lineTo(right, position);
    ctx.stroke();
    ctx.fillText(yLabels[i], left - 8, position + 4);
  });
  ctx.textAlign = 'center';
  const intervals = Math.min(days, Math.max(1, Math.floor((right - left) / 78)));
  for (let i = 0; i <= intervals; i++) {
    const day = firstDay + (intervals ? Math.round(days * i / intervals) : 0) * xpProgressChartDay;
    ctx.fillText(dateLabel.format(day), x(day), height - 9);
  }

  const readings = new Map();
  for (const {label, points, color} of series) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 2;
    for (let i = 1; i < points.length; i++) {
      const previous = points[i - 1], point = points[i];
      ctx.setLineDash(point.day - previous.day > xpProgressChartDay ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x(previous.day), y(previous.rate));
      ctx.lineTo(x(point.day), y(point.rate));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const {day, rate, estimated} of points) {
      ctx.beginPath();
      ctx.arc(x(day), y(rate), 3, 0, Math.PI * 2);
      ctx.fill();
      if (!readings.has(day)) readings.set(day, {day, x: x(day), values: []});
      readings.get(day).values.push({label, rate, color, estimated});
    }
  }
  return {left, right, top, bottom, readings: [...readings.values()]};
}

function createXpProgressChart(figure) {
  const canvas = figure.querySelector('canvas'), tip = figure.querySelector('.xpProgressChartTip');
  const legend = figure.querySelector('figcaption');
  let series = [], plot = null, active = null;
  function hideTip() { tip.hidden = true; active = null; }
  function draw() { hideTip(); plot = drawXpProgressChart(canvas, series); }
  new ResizeObserver(draw).observe(canvas);
  canvas.onpointerleave = hideTip;
  canvas.onpointermove = event => {
    if (!plot) return;
    const {offsetX: x, offsetY: y} = event;
    if (x < plot.left || x > plot.right || y < plot.top || y > plot.bottom) return hideTip();
    let nearest = null, distance = 16;
    for (const reading of plot.readings) {
      const delta = Math.abs(reading.x - x);
      if (delta < distance) { nearest = reading; distance = delta; }
    }
    if (!nearest) return hideTip();
    if (nearest === active) return;
    active = nearest;
    tip.replaceChildren();
    lineupElement(tip, 'strong', '', xpProgressDate.format(nearest.day));
    for (const {label, rate, color, estimated} of nearest.values) {
      const entry = lineupElement(tip, 'div', '', label + ' · ' + archiveNumber(rate) + ' XP/hour' + (estimated ? ' (estimated)' : ''));
      entry.style.setProperty('--series-color', color);
    }
    tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(nearest.x + 12, canvas.clientWidth - tip.offsetWidth - 8)) + 'px';
  };
  return (rows, labels = ['Overall'], labelFor = row => row.label ?? 'Overall') => {
    series = xpProgressChartSeries(rows, labels, labelFor);
    figure.hidden = !series.length;
    if (legend) {
      legend.hidden = labels.length === 1 && labels[0] === 'Overall';
      legend.replaceChildren();
      for (const {label, color} of series) {
        lineupElement(legend, 'span', '', label).style.setProperty('--series-color', color);
      }
    }
    draw();
  };
}
