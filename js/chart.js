// Tiny dependency-free canvas charts with hover tooltips, HiDPI and dark mode.
// Usage: <div class="chart"><canvas id="c" aria-label="Describe the chart" role="img"></canvas></div>
//   lineChart($('#c'), { labels, series: [{ name, data, color? }], y: money, stacked?: false, area?: false })
//   barChart($('#c'),  { labels, series: [{ name, data }], y: money, stacked?: false })
//   donutChart($('#c'), { labels, data, y: money, center?: 'text' })
//   scatterChart($('#c'), { series: [{ name, points: [[x, y], ...], color?, size? }], x: pct, y: pct })
// Calling again on the same canvas redraws it (safe on every input change).

const PALETTE = ['var(--accent)', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#64748b', '#f97316'];
const state = new WeakMap();

function cssColor(canvas, c) {
  if (!c.startsWith('var(')) return c;
  const v = getComputedStyle(canvas).getPropertyValue(c.slice(4, -1).trim()).trim();
  return v || '#2563eb';
}
function theme(canvas) {
  const cs = getComputedStyle(canvas);
  const get = (n, d) => cs.getPropertyValue(n).trim() || d;
  return { fg: get('--fg', '#111'), muted: get('--muted', '#666'), line: get('--line', '#ddd'), card: get('--card', '#fff') };
}
function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) { const d = Math.abs(min) || 1; min -= d / 2; max += d / 2; }
  const span = max - min, step0 = span / count, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return out;
}
const shortNum = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(v * 100) / 100);
};

function setup(canvas, opts, drawFn) {
  let st = state.get(canvas);
  if (!st) {
    const tip = document.createElement('div');
    tip.className = 'tip';
    canvas.parentElement.append(tip);
    st = { tip, opts, drawFn };
    state.set(canvas, st);
    const ro = new ResizeObserver(() => st.drawFn(canvas, st.opts, st));
    ro.observe(canvas.parentElement);
    canvas.addEventListener('mousemove', (e) => st.hover && st.hover(e));
    canvas.addEventListener('mouseleave', () => { st.tip.style.display = 'none'; st.hoverIdx = null; st.drawFn(canvas, st.opts, st); });
  }
  st.opts = opts; st.drawFn = drawFn;
  drawFn(canvas, opts, st);
}
function prep(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || canvas.parentElement.clientWidth || 600;
  const hgt = canvas.clientHeight || canvas.parentElement.clientHeight || 300;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hgt);
  ctx.font = '12px system-ui, sans-serif';
  return { ctx, w, h: hgt };
}
function legend(ctx, items, x, y, t) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (const it of items) {
    ctx.fillStyle = it.color; ctx.fillRect(x, y - 5, 10, 10);
    ctx.fillStyle = t.fg; ctx.fillText(it.name, x + 14, y);
    x += 24 + ctx.measureText(it.name).width;
  }
}
function showTip(st, canvas, html, px, py) {
  const tip = st.tip;
  tip.replaceChildren();
  for (const [label, color] of html) {
    const row = document.createElement('div');
    if (color) { const sw = document.createElement('span'); sw.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:${color}`; row.append(sw); }
    row.append(label); tip.append(row);
  }
  tip.style.display = 'block';
  const W = canvas.clientWidth, tw = tip.offsetWidth;
  tip.style.left = Math.min(Math.max(4, px + 12), W - tw - 4) + 'px';
  tip.style.top = Math.max(4, py - 10) + 'px';
}

function axesChart(kind) {
  return function draw(canvas, o, st) {
    const { ctx, w, h } = prep(canvas), t = theme(canvas);
    const labels = o.labels || [], series = (o.series || []).map((s, i) => ({ ...s, color: cssColor(canvas, s.color || PALETTE[i % PALETTE.length]) }));
    const fy = o.y || shortNum, fx = o.x || ((v) => String(v));
    const n = labels.length;
    // stacked totals
    const stacks = labels.map((_, i) => series.map((s) => Number(s.data[i]) || 0));
    let vals = [];
    if (o.stacked) stacks.forEach((col) => { let p = 0, q = 0; col.forEach((v) => (v >= 0 ? (p += v) : (q += v))); vals.push(p, q); });
    else series.forEach((s) => s.data.forEach((v) => Number.isFinite(v) && vals.push(v)));
    if (kind === 'bar' || o.zero !== false) vals.push(0);
    if (!vals.length) vals = [0, 1];
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
    const yMin = ticks[0], yMax = ticks[ticks.length - 1];
    ctx.font = '12px system-ui, sans-serif';
    const padL = Math.max(...ticks.map((v) => ctx.measureText(shortNum(v)).width)) + 14, padR = 12, padT = series.length > 1 || o.legend ? 28 : 12, padB = 26;
    const pw = w - padL - padR, ph = h - padT - padB;
    const X = (i) => padL + (kind === 'bar' ? (i + 0.5) * (pw / Math.max(n, 1)) : n > 1 ? (i * pw) / (n - 1) : pw / 2);
    const Y = (v) => padT + ph - ((v - yMin) / (yMax - yMin || 1)) * ph;
    // grid
    ctx.strokeStyle = t.line; ctx.fillStyle = t.muted; ctx.lineWidth = 1; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of ticks) { const y = Math.round(Y(v)) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke(); ctx.fillText(shortNum(v), padL - 6, y); }
    if (yMin < 0 && yMax > 0) { ctx.strokeStyle = t.muted; ctx.beginPath(); ctx.moveTo(padL, Y(0)); ctx.lineTo(w - padR, Y(0)); ctx.stroke(); }
    // x labels (thinned)
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = t.muted;
    const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 70))));
    for (let i = 0; i < n; i += every) ctx.fillText(fx(labels[i]), X(i), h - padB + 7);
    if (series.length > 1 || o.legend) legend(ctx, series, padL, 12, t);
    if (kind === 'bar') {
      const groupW = (pw / Math.max(n, 1)) * 0.72, k = o.stacked ? 1 : series.length, bw = groupW / k;
      labels.forEach((_, i) => {
        let pos = 0, neg = 0;
        series.forEach((s, si) => {
          const v = Number(s.data[i]) || 0;
          ctx.fillStyle = s.color; ctx.globalAlpha = st.hoverIdx == null || st.hoverIdx === i ? 1 : 0.55;
          let x0 = X(i) - groupW / 2 + (o.stacked ? 0 : si * bw), y0, y1;
          if (o.stacked) { if (v >= 0) { y0 = Y(pos + v); y1 = Y(pos); pos += v; } else { y0 = Y(neg); y1 = Y(neg + v); neg += v; } }
          else { y0 = Y(Math.max(0, v)); y1 = Y(Math.min(0, v)); }
          ctx.fillRect(x0, y0, Math.max(1, bw - (o.stacked ? 0 : 2)), Math.max(1, y1 - y0));
        });
      });
      ctx.globalAlpha = 1;
    } else {
      const base = labels.map(() => 0);
      series.forEach((s) => {
        const pts = labels.map((_, i) => { const raw = s.data[i]; const v = raw == null || raw === '' ? NaN : Number(raw); const top = o.stacked ? base[i] + (v || 0) : v; return [X(i), Number.isFinite(top) ? Y(top) : null, o.stacked ? Y(base[i]) : Y(Math.max(yMin, 0))]; });
        if (o.area || o.stacked) {
          ctx.beginPath(); let started = false;
          pts.forEach(([x, y]) => { if (y == null) return; started ? ctx.lineTo(x, y) : ctx.moveTo(x, y); started = true; });
          for (let i = pts.length - 1; i >= 0; i--) if (pts[i][1] != null) ctx.lineTo(pts[i][0], pts[i][2]);
          ctx.closePath(); ctx.globalAlpha = 0.18; ctx.fillStyle = s.color; ctx.fill(); ctx.globalAlpha = 1;
        }
        ctx.beginPath(); let started = false;
        pts.forEach(([x, y]) => { if (y == null) { started = false; return; } started ? ctx.lineTo(x, y) : ctx.moveTo(x, y); started = true; });
        ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.setLineDash(s.dash ? [5, 4] : []); ctx.stroke(); ctx.setLineDash([]);
        if (o.stacked) labels.forEach((_, i) => (base[i] += Number(s.data[i]) || 0));
      });
      if (st.hoverIdx != null) { ctx.strokeStyle = t.muted; ctx.beginPath(); ctx.moveTo(X(st.hoverIdx), padT); ctx.lineTo(X(st.hoverIdx), padT + ph); ctx.stroke(); }
    }
    st.hover = (e) => {
      const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left;
      if (!n) return;
      let i = kind === 'bar' ? Math.floor((mx - padL) / (pw / n)) : Math.round(((mx - padL) / pw) * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      if (i !== st.hoverIdx) { st.hoverIdx = i; draw(canvas, o, st); }
      showTip(st, canvas, [[fx(labels[i])], ...series.map((s) => [`${s.name ? s.name + ': ' : ''}${fy(Number(s.data[i]))}`, s.color])], mx, e.clientY - r.top);
    };
  };
}
const drawLine = axesChart('line'), drawBar = axesChart('bar');
export function lineChart(canvas, opts) { setup(canvas, opts, drawLine); }
export function barChart(canvas, opts) { setup(canvas, opts, drawBar); }

function drawDonut(canvas, o, st) {
  const { ctx, w, h } = prep(canvas), t = theme(canvas);
  const data = (o.data || []).map((v) => Math.max(0, Number(v) || 0)), total = data.reduce((a, b) => a + b, 0);
  const colors = data.map((_, i) => cssColor(canvas, (o.colors && o.colors[i]) || PALETTE[i % PALETTE.length]));
  const legendW = Math.min(220, w * 0.45), cx = (w - legendW) / 2, cy = h / 2, R = Math.max(20, Math.min(cx, cy) - 10), r = R * 0.6;
  let a = -Math.PI / 2; const arcs = [];
  if (total <= 0) { ctx.strokeStyle = t.line; ctx.lineWidth = R - r; ctx.beginPath(); ctx.arc(cx, cy, (R + r) / 2, 0, Math.PI * 2); ctx.stroke(); }
  data.forEach((v, i) => {
    if (total <= 0) return;
    const da = (v / total) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(cx, cy, st.hoverIdx === i ? R + 4 : R, a, a + da); ctx.arc(cx, cy, r, a + da, a, true); ctx.closePath();
    ctx.fillStyle = colors[i]; ctx.fill(); arcs.push([a, a + da]); a += da;
  });
  ctx.fillStyle = t.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 14px system-ui, sans-serif';
  if (o.center) ctx.fillText(o.center, cx, cy);
  ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left';
  const fy = o.y || shortNum, lx = w - legendW + 8;
  (o.labels || []).forEach((lab, i) => {
    const y = 16 + i * 20; if (y > h - 8) return;
    ctx.fillStyle = colors[i]; ctx.fillRect(lx, y - 5, 10, 10);
    ctx.fillStyle = t.fg; ctx.fillText(`${lab} · ${total ? Math.round((data[i] / total) * 100) : 0}%`, lx + 16, y);
  });
  st.hover = (e) => {
    const rc = canvas.getBoundingClientRect(), x = e.clientX - rc.left - cx, y = e.clientY - rc.top - cy, d = Math.hypot(x, y);
    let ang = Math.atan2(y, x); if (ang < -Math.PI / 2) ang += Math.PI * 2;
    const i = d >= r && d <= R + 4 ? arcs.findIndex(([s, en]) => ang >= s && ang < en) : -1;
    if (i < 0) { st.tip.style.display = 'none'; if (st.hoverIdx != null) { st.hoverIdx = null; drawDonut(canvas, o, st); } return; }
    if (i !== st.hoverIdx) { st.hoverIdx = i; drawDonut(canvas, o, st); }
    showTip(st, canvas, [[`${o.labels[i]}: ${fy(data[i])}`, colors[i]]], e.clientX - rc.left, e.clientY - rc.top);
  };
}
export function donutChart(canvas, opts) { setup(canvas, opts, drawDonut); }

function drawScatter(canvas, o, st) {
  const { ctx, w, h } = prep(canvas), t = theme(canvas);
  const series = (o.series || []).map((s, i) => ({ ...s, color: cssColor(canvas, s.color || PALETTE[i % PALETTE.length]) }));
  const xs = [], ys = []; series.forEach((s) => s.points.forEach(([x, y]) => { if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); } }));
  if (!xs.length) { xs.push(0, 1); ys.push(0, 1); }
  const tx = niceTicks(Math.min(...xs), Math.max(...xs)), ty = niceTicks(Math.min(...ys), Math.max(...ys));
  const fx = o.x || shortNum, fy = o.y || shortNum;
  ctx.font = '12px system-ui, sans-serif';
  const padL = Math.max(...ty.map((v) => ctx.measureText(fy(v)).width)) + 14, padR = 12, padT = 28, padB = 26, pw = w - padL - padR, ph = h - padT - padB;
  const X = (v) => padL + ((v - tx[0]) / (tx[tx.length - 1] - tx[0] || 1)) * pw, Y = (v) => padT + ph - ((v - ty[0]) / (ty[ty.length - 1] - ty[0] || 1)) * ph;
  ctx.strokeStyle = t.line; ctx.fillStyle = t.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ty.forEach((v) => { const y = Math.round(Y(v)) + 0.5; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke(); ctx.fillText(fy(v), padL - 6, y); });
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  tx.forEach((v) => ctx.fillText(fx(v), X(v), h - padB + 7));
  legend(ctx, series, padL, 12, t);
  const all = [];
  series.forEach((s) => s.points.forEach((p) => {
    const [x, y] = p; if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    ctx.globalAlpha = s.alpha ?? 0.85; ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(X(x), Y(y), s.size || 3, 0, Math.PI * 2); ctx.fill();
    all.push([X(x), Y(y), s, p]);
  }));
  ctx.globalAlpha = 1;
  st.hover = (e) => {
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 144;
    for (const a of all) { const d = (a[0] - mx) ** 2 + (a[1] - my) ** 2; if (d < bd) { bd = d; best = a; } }
    if (!best) { st.tip.style.display = 'none'; return; }
    const [, , s, p] = best;
    showTip(st, canvas, [[`${s.name || ''}${p[2] ? ' · ' + p[2] : ''}`, s.color], [`x: ${fx(p[0])}  y: ${fy(p[1])}`]], mx, my);
  };
}
export function scatterChart(canvas, opts) { setup(canvas, opts, drawScatter); }
