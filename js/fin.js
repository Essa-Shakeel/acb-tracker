// Shared pure finance helpers (no DOM). Safe to import from calc.js and Node tests.

/** Round to d decimals, half away from zero, float-safe: round(10.075) = 10.08, round(114.975) = 114.98. */
export function round(x, d = 2) {
  if (!Number.isFinite(x)) return x;
  const f = 10 ** d;
  return (Math.sign(x) * Math.round(Number((Math.abs(x) * f).toPrecision(15)))) / f;
}
/** Round to cents. */
export const round2 = (x) => round(x, 2);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);

/**
 * Payment per period for a loan/annuity. rate = periodic rate (0.05/12), n = periods.
 * Returns a POSITIVE payment for a positive pv. balloon = balance still owed after n payments.
 * due: 1 = payments at start of period. Example: pmt(0.05/12, 300, 200000) = 1169.18
 */
export function pmt(rate, n, pv, balloon = 0, due = 0) {
  if (n <= 0) return NaN;
  if (rate === 0) return (pv - balloon) / n;
  const f = (1 + rate) ** n;
  return (rate * (pv * f - balloon)) / ((f - 1) * (1 + rate * due));
}
/** Future value of pv and level payments pmtAmt (both treated as deposits, positive). */
export function fv(rate, n, pmtAmt = 0, pv = 0, due = 0) {
  if (rate === 0) return pv + pmtAmt * n;
  const f = (1 + rate) ** n;
  return pv * f + pmtAmt * (1 + rate * due) * (f - 1) / rate;
}
/** Present value of level payments pmtAmt over n periods plus a lump fvAmt at the end. */
export function pv(rate, n, pmtAmt = 0, fvAmt = 0, due = 0) {
  if (rate === 0) return pmtAmt * n + fvAmt;
  const f = (1 + rate) ** n;
  return pmtAmt * (1 + rate * due) * (1 - 1 / f) / rate + fvAmt / f;
}
/** Number of periods to repay pv with payment p at periodic rate (Infinity if never). */
export function nper(rate, p, pvAmt) {
  if (p <= 0) return Infinity;
  if (rate === 0) return pvAmt / p;
  const x = 1 - (rate * pvAmt) / p;
  if (x <= 0) return Infinity;
  return -Math.log(x) / Math.log(1 + rate);
}
/** NPV where cfs[0] is at t=0 (not discounted). */
export function npv(rate, cfs) {
  return cfs.reduce((s, cf, t) => s + cf / (1 + rate) ** t, 0);
}
/** Find a root of f on [lo, hi] by bisection. Returns NaN if no sign change. */
export function bisect(f, lo, hi, tol = 1e-10, maxIter = 300) {
  let flo = f(lo), fhi = f(hi);
  if (Number.isNaN(flo) || Number.isNaN(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < maxIter; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (Math.abs(fm) < tol || (hi - lo) / 2 < tol) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}
/** Periodic IRR of cash flows (t=0..n). Searches -99%..+1000%. NaN if none. */
export function irr(cfs, lo = -0.99, hi = 10) {
  return bisect((r) => npv(r, cfs), lo, hi, 1e-12);
}
/** Count sign changes in a cash-flow series (more than 1 => IRR may not be unique). */
export function signChanges(cfs) {
  let c = 0, prev = 0;
  for (const x of cfs) { const s = Math.sign(x); if (s && prev && s !== prev) c++; if (s) prev = s; }
  return c;
}
/** Effective periodic rate for nominal annual rate compounded m times/yr, paid p times/yr. */
export function periodicRate(annual, m, p) {
  if (m === Infinity) return Math.exp(annual / p) - 1;
  return (1 + annual / m) ** (m / p) - 1;
}
/**
 * Split total into parts proportional to weights, rounded to cents, summing EXACTLY to total
 * (largest-remainder method).
 */
export function splitCents(total, weights) {
  const W = sum(weights);
  const cents = Math.round(total * 100);
  if (W <= 0 || !weights.length) return weights.map(() => 0);
  const raw = weights.map((w) => (cents * w) / W);
  const base = raw.map(Math.floor);
  let left = cents - sum(base);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) base[order[k][1]]++;
  return base.map((c) => c / 100);
}
/** Seeded PRNG (mulberry32). Returns () => [0,1). */
export function rng(seed = 42) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Standard normal sampler using a uniform generator (Box-Muller). */
export function normal(rand) {
  let u = 0, v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
/** Standard normal CDF (Abramowitz-Stegun 7.1.26 via erf, |err| < 1.5e-7). */
export function normCdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}
export const normPdf = (x) => Math.exp(-(x * x) / 2) / Math.sqrt(2 * Math.PI);
/** Percentile (0..1) of a numeric array, linear interpolation. */
export function percentile(arr, p) {
  if (!arr.length) return NaN;
  const a = [...arr].sort((x, y) => x - y);
  const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}
export const mean = (a) => (a.length ? sum(a) / a.length : NaN);
export function stdev(a, sample = true) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - (sample ? 1 : 0)));
}
/** Apply marginal brackets [{from, rate}] sorted by from (rate as fraction). Returns total tax. */
export function bracketTax(income, brackets) {
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const lo = brackets[i].from, hi = i + 1 < brackets.length ? brackets[i + 1].from : Infinity;
    if (income > lo) tax += (Math.min(income, hi) - lo) * brackets[i].rate;
  }
  return tax;
}
/** Parse 'YYYY-MM-DD' as a UTC date; format back. Avoids timezone off-by-one bugs. */
export const parseDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)); };
export const fmtDate = (dt) => dt.toISOString().slice(0, 10);
export const addDays = (dt, n) => new Date(dt.getTime() + n * 86400000);
export const daysBetween = (a, b) => Math.round((b.getTime() - a.getTime()) / 86400000);
export function addMonths(dt, n) {
  const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + n, d = dt.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last)));
}
