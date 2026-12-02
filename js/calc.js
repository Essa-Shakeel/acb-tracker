// Adjusted cost base (ACB) maths for Canadian investors. Pure functions, no DOM.
import { round2, parseDate, addDays, fmtDate } from './fin.js';

export const TYPES = ['buy', 'sell', 'roc', 'drip', 'cgd'];
const BUYS = new Set(['buy', 'drip']);

/**
 * Run transactions through the pooled-average ACB method, one pool per security.
 * tx: {date 'YYYY-MM-DD', sec, type, units, price, fees, amount}
 *   buy/sell/drip use units x price (+/- fees). roc and cgd use the total dollar `amount`.
 * Superficial loss: loss on a sale where identical units were bought in the 30 days before or after
 * AND are still held 30 days after the sale. Denied part = loss x min(sold, bought, still held) / sold,
 * added back to the ACB pool (pooled average, so the repurchased units carry it).
 * Returns {rows, byYear, positions, warnings}. byYear: {year: {gains, losses, net, taxable}}.
 */
export function analyze(txs, inclusion = 50) {
  const inc = Math.min(100, Math.max(0, Number(inclusion) || 0)) / 100;
  const list = (txs || [])
    .map((t, idx) => ({
      idx, date: String(t.date || ''), sec: String(t.sec || '').trim().toUpperCase(), type: String(t.type || '').toLowerCase(),
      units: Math.max(0, Number(t.units) || 0), price: Math.max(0, Number(t.price) || 0),
      fees: Math.max(0, Number(t.fees) || 0), amount: Math.max(0, Number(t.amount) || 0),
    }))
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.sec && TYPES.includes(t.type))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.idx - b.idx));

  // units held after each transaction, per security (needed to test "still held 30 days after")
  const held = {};
  for (const t of list) {
    held[t.sec] = held[t.sec] || [];
    const prev = held[t.sec].length ? held[t.sec][held[t.sec].length - 1].units : 0;
    const d = BUYS.has(t.type) ? t.units : t.type === 'sell' ? -Math.min(t.units, prev) : 0;
    held[t.sec].push({ date: t.date, units: prev + d });
  }
  const heldOn = (sec, date) => (held[sec] || []).filter((h) => h.date <= date).pop()?.units || 0;

  const pool = {}, rows = [], warnings = [], byYear = {};
  for (const t of list) {
    const p = (pool[t.sec] = pool[t.sec] || { units: 0, acb: 0 });
    const r = { ...t, year: Number(t.date.slice(0, 4)), proceeds: 0, acbRemoved: 0, rawGain: 0, denied: 0, gain: 0, superficial: false, note: '' };
    if (BUYS.has(t.type)) {
      p.acb = round2(p.acb + t.units * t.price + t.fees); p.units += t.units;
      r.note = t.type === 'drip' ? 'Reinvested distribution adds to ACB' : '';
    } else if (t.type === 'cgd') {
      p.acb = round2(p.acb + t.amount); r.note = 'Phantom gain distribution adds to ACB';
    } else if (t.type === 'roc') {
      const left = round2(p.acb - t.amount);
      if (left < 0) { r.gain = r.rawGain = -left; p.acb = 0; r.note = 'ROC exceeds ACB: excess is a capital gain'; }
      else { p.acb = left; r.note = 'Return of capital reduces ACB'; }
    } else {
      const sold = Math.min(t.units, p.units);
      if (sold < t.units) warnings.push(`${t.date} ${t.sec}: sold ${t.units} units but only ${p.units} held. Counted ${sold}.`);
      r.units = sold;
      r.proceeds = round2(sold * t.price - t.fees);
      r.acbRemoved = p.units > 0 ? round2((p.acb * sold) / p.units) : 0;
      r.rawGain = round2(r.proceeds - r.acbRemoved);
      p.acb = round2(p.acb - r.acbRemoved); p.units -= sold;
      r.gain = r.rawGain;
      if (r.rawGain < 0 && sold > 0) {
        const lo = fmtDate(addDays(parseDate(t.date), -30)), hi = fmtDate(addDays(parseDate(t.date), 30));
        const bought = list.filter((x) => x.sec === t.sec && BUYS.has(x.type) && x.date >= lo && x.date <= hi).reduce((s, x) => s + x.units, 0);
        const ratio = Math.min(sold, bought, heldOn(t.sec, hi)) / sold;
        if (ratio > 0) {
          r.superficial = true;
          r.denied = round2(-r.rawGain * ratio); r.gain = round2(r.rawGain + r.denied);
          p.acb = round2(p.acb + r.denied);
          r.note = `Superficial loss: ${r.denied.toFixed(2)} denied and added to ACB`;
        }
      }
    }
    r.unitsAfter = p.units; r.acbAfter = p.acb; r.perUnit = p.units > 0 ? p.acb / p.units : 0;
    rows.push(r);
    if (t.type === 'sell' || r.gain) {
      const y = (byYear[r.year] = byYear[r.year] || { gains: 0, losses: 0, net: 0, taxable: 0 });
      if (r.gain >= 0) y.gains = round2(y.gains + r.gain); else y.losses = round2(y.losses + r.gain);
    }
  }
  for (const y of Object.values(byYear)) { y.net = round2(y.gains + y.losses); y.taxable = round2(y.net * inc); }
  const positions = Object.entries(pool).map(([sec, p]) => ({ sec, units: p.units, acb: p.acb, perUnit: p.units > 0 ? p.acb / p.units : 0 }));
  return { rows, byYear, positions, warnings };
}

const HEAD = { date: 'date', security: 'sec', sec: 'sec', ticker: 'sec', type: 'type', units: 'units', shares: 'units', price: 'price', fees: 'fees', commission: 'fees', amount: 'amount' };
const ALIAS = { buy: 'buy', purchase: 'buy', sell: 'sell', sale: 'sell', roc: 'roc', 'return of capital': 'roc', drip: 'drip', reinvest: 'drip', 'reinvested distribution': 'drip', cgd: 'cgd', 'capital gains distribution': 'cgd', phantom: 'cgd' };

/** Rows from parseCSV (first row = header) to tx objects. Rows with a bad date or type are skipped. */
export function txFromRows(rows) {
  if (!rows.length) return [];
  const cols = rows[0].map((c) => HEAD[c.toLowerCase().trim()]);
  const num = (s) => { const v = parseFloat(String(s ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(v) ? v : 0; };
  return rows.slice(1).map((r) => {
    const o = {};
    cols.forEach((k, i) => { if (k) o[k] = r[i]; });
    return { date: o.date || '', sec: (o.sec || '').toUpperCase(), type: ALIAS[String(o.type || '').toLowerCase()] || '', units: num(o.units), price: num(o.price), fees: num(o.fees), amount: num(o.amount) };
  }).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.sec && t.type);
}
