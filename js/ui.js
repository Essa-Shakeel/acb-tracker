// Shared UI helpers (browser only). Import what you need in app.js.

// Smoke-test hooks: any uncaught error is recorded on <html data-error>.
if (typeof window !== 'undefined') {
  const mark = (msg) => { document.documentElement.dataset.error = String(msg).slice(0, 300); };
  window.addEventListener('error', (e) => mark(e.message || e.error));
  window.addEventListener('unhandledrejection', (e) => mark(e.reason && e.reason.message ? e.reason.message : e.reason));
}
/** Call once after the first render. Tells the smoke test the app loaded. */
export function ready() { document.documentElement.dataset.ready = '1'; }

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** h('div', {class:'x', text:'hi', onclick: fn, 'aria-label':'..'}, child1, child2) */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

/* ---------- formatting (never shows NaN) ---------- */
const ok = (n) => typeof n === 'number' && Number.isFinite(n);
export let CURRENCY = 'CAD';
export function setCurrency(c) { CURRENCY = c; }
/** money(1234.5) -> "$1,234.50". d = decimals. */
export function money(n, d = 2, cur = CURRENCY) {
  if (!ok(n)) return n === Infinity ? '∞' : 'n/a';
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: cur, minimumFractionDigits: d, maximumFractionDigits: d }).format(n).replace('US$', '$');
}
/** pct(0.256) -> "25.60%". Takes a FRACTION. */
export function pct(n, d = 2) { return ok(n) ? (n * 100).toFixed(d) + '%' : (n === Infinity ? '∞' : 'n/a'); }
/** num(1234.567, 1) -> "1,234.6" */
export function num(n, d = 0) {
  if (!ok(n)) return n === Infinity ? '∞' : 'n/a';
  return new Intl.NumberFormat('en-CA', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}
/** 26 -> "2 yrs 2 mos" */
export function months(m) {
  if (!ok(m)) return m === Infinity ? 'Never' : 'n/a';
  m = Math.ceil(m - 1e-6);
  const y = Math.floor(m / 12), r = m % 12;
  return [y ? `${y} yr${y > 1 ? 's' : ''}` : '', r ? `${r} mo${r > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ') || '0 mos';
}

/* ---------- forms ---------- */
/** Read all named controls of a form: number/range -> Number (blank -> 0), checkbox -> boolean, else string. */
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else if (el.type === 'number' || el.type === 'range') { const v = parseFloat(el.value); out[el.name] = Number.isFinite(v) ? v : 0; }
    else out[el.name] = el.value;
  }
  return out;
}
/** Set named controls from an object. */
export function writeForm(form, values = {}) {
  for (const el of form.elements) {
    if (!el.name || !(el.name in values)) continue;
    const v = values[el.name];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'radio') el.checked = el.value === String(v);
    else el.value = v;
  }
}
/** Run fn on every input/change inside root, batched to one call per frame. */
export function onInput(root, fn) {
  let queued = false;
  const run = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; fn(); }); };
  root.addEventListener('input', run);
  root.addEventListener('change', run);
  return run;
}

/* ---------- storage + sharing ---------- */
/** store('my-tool') -> {get(defaultValue), set(value), clear()} using localStorage JSON. */
export function store(key) {
  const k = 'f100:' + key;
  return {
    get(def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch { return def; } },
    set(v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
    clear() { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
}
/** Save state into the URL hash (shareable link). */
export function writeHash(obj) {
  const s = btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  history.replaceState(null, '', '#s=' + s);
  return location.href;
}
export function readHash() {
  const m = location.hash.match(/s=([\w-]+)/);
  if (!m) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; }
}

/* ---------- CSV ---------- */
/** Robust CSV parser: quotes, escaped quotes, CRLF, auto-detects ; or tab delimiters. Returns string[][] */
export function parseCSV(text, delim) {
  text = String(text || '').replace(/^﻿/, '');
  if (!delim) { const first = text.split(/\r?\n/)[0] || ''; delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]; }
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}
/** "$1,234.50" / "(45.00)" / "1.234,50" -> number */
export function toNumber(s) {
  if (typeof s === 'number') return s;
  let t = String(s || '').trim();
  const neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /-$/.test(t);
  t = t.replace(/[^\d.,]/g, '');
  if (/,\d{1,2}$/.test(t) && !/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const v = parseFloat(t);
  return Number.isFinite(v) ? (neg ? -v : v) : NaN;
}
export function toCSV(rows) {
  return rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
}
export function download(filename, text, type = 'text/csv') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
/** Read a File (from <input type=file>) as text. */
export const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file); });

/* ---------- output widgets ---------- */
/**
 * kpis(el, [{label, value, tone}]) tone: 'main' | 'good' | 'bad' | 'warn' | ''.
 * value is a preformatted string.
 */
export function kpis(el, items) {
  el.replaceChildren(...items.map((it) => h('div', { class: 'kpi ' + (it.tone || '') }, h('div', { class: 'k', text: it.label }), h('div', { class: 'v', text: it.value }))));
}
/**
 * table(el, headers, rows, opts) -> renders a read-only table. Cells are strings/numbers (preformatted).
 * opts.num = array of column indexes to right-align; opts.highlight = row index set; opts.tall = scroll box.
 */
export function table(el, headers, rows, opts = {}) {
  const numCols = new Set(opts.num || []);
  const hl = new Set(opts.highlight || []);
  const t = h('table', {},
    h('thead', {}, h('tr', {}, headers.map((x, i) => h('th', { class: numCols.has(i) ? 'n' : '', scope: 'col', text: x })))),
    h('tbody', {}, rows.map((r, ri) => h('tr', { class: hl.has(ri) ? 'hl' : '' }, r.map((c, i) => h('td', { class: numCols.has(i) ? 'n' : '', text: c }))))));
  el.replaceChildren(h('div', { class: 'table-wrap' + (opts.tall ? ' tall' : '') }, t));
}
/** progress(el, fraction) */
export function progress(el, f) {
  const w = Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0)) * 100;
  el.replaceChildren(h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': Math.round(w), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: `width:${w}%` })));
}

/**
 * Editable rows table.
 * const ed = rowEditor(el, { columns: [{key:'name', label:'Name', type:'text'}, {key:'amt', label:'Amount', type:'number', step:'any'},
 *   {key:'cycle', label:'Cycle', type:'select', options:[['monthly','Monthly'],['yearly','Yearly']]}, {key:'on', label:'Cancel?', type:'checkbox'}],
 *   rows: [...], onChange: (rows) => render(), addLabel: '+ Add row', blank: {name:'', amt:0} });
 * ed.get() -> rows (numbers parsed), ed.set(rows)
 */
export function rowEditor(el, cfg) {
  let rows = (cfg.rows || []).map((r) => ({ ...r }));
  const cols = cfg.columns;
  const blank = () => ({ ...(cfg.blank || Object.fromEntries(cols.map((c) => [c.key, c.type === 'number' ? 0 : c.type === 'checkbox' ? false : '']))) });
  const fire = () => cfg.onChange && cfg.onChange(rows.map((r) => ({ ...r })));
  function cell(r, c, i) {
    const label = `${c.label} row ${i + 1}`;
    let input;
    if (c.type === 'select') {
      input = h('select', { 'aria-label': label }, (c.options || []).map(([v, t]) => h('option', { value: v, text: t })));
      input.value = r[c.key] ?? (c.options && c.options[0] ? c.options[0][0] : '');
    } else if (c.type === 'checkbox') {
      input = h('input', { type: 'checkbox', 'aria-label': label });
      input.checked = !!r[c.key];
    } else {
      input = h('input', { type: c.type || 'text', 'aria-label': label, step: c.step || (c.type === 'number' ? 'any' : null), min: c.min ?? null, placeholder: c.placeholder || null });
      input.value = r[c.key] ?? '';
    }
    input.addEventListener(c.type === 'checkbox' || c.type === 'select' ? 'change' : 'input', () => {
      let v = c.type === 'checkbox' ? input.checked : input.value;
      if (c.type === 'number') { v = parseFloat(v); if (!Number.isFinite(v)) v = 0; }
      rows[i][c.key] = v; fire();
    });
    return h('td', {}, input);
  }
  function draw() {
    const body = h('tbody', {}, rows.map((r, i) => h('tr', {}, cols.map((c) => cell(r, c, i)),
      h('td', {}, h('button', { type: 'button', class: 'icon', 'aria-label': `Remove row ${i + 1}`, text: '✕', onclick: () => { rows.splice(i, 1); draw(); fire(); } })))));
    el.replaceChildren(
      h('div', { class: 'table-wrap' }, h('table', { class: 'edit' }, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', text: c.label })), h('th', {}, h('span', { class: 'sr', text: 'Remove' })))), body)),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'ghost small', text: cfg.addLabel || '+ Add row', onclick: () => { rows.push(blank()); draw(); fire(); } })));
  }
  draw();
  return { get: () => rows.map((r) => ({ ...r })), set(next) { rows = next.map((r) => ({ ...r })); draw(); fire(); } };
}

/** Segmented toggle: seg(el, [['a','Label A'],['b','Label B']], 'a', (v)=>...) */
export function seg(el, options, value, onPick) {
  let cur = value;
  const draw = () => el.replaceChildren(...options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), text: t, onclick: () => { cur = v; draw(); onPick(v); } })));
  el.classList.add('seg'); el.setAttribute('role', 'group'); draw();
  return { get: () => cur, set(v) { cur = v; draw(); } };
}
