import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, txFromRows } from '../js/calc.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);
const T = (date, sec, type, units, price, fees = 0, amount = 0) => ({ date, sec, type, units, price, fees, amount });

test('spec: buy 100@10 fee 10, buy 100@12 fee 10 gives ACB 2220 and 11.10 per unit', () => {
  const r = analyze([T('2025-01-02', 'XEQT', 'buy', 100, 10, 10), T('2025-02-03', 'XEQT', 'buy', 100, 12, 10)]);
  const last = r.rows[1];
  near(last.acbAfter, 2220);
  near(last.perUnit, 11.1);
  assert.equal(last.unitsAfter, 200);
});

test('spec: then sell 50@15 fee 10 gives gain 185 (740 proceeds - 555 ACB)', () => {
  const r = analyze([T('2025-01-02', 'XEQT', 'buy', 100, 10, 10), T('2025-02-03', 'XEQT', 'buy', 100, 12, 10), T('2025-06-02', 'XEQT', 'sell', 50, 15, 10)]);
  const s = r.rows[2];
  near(s.proceeds, 740);
  near(s.acbRemoved, 555);
  near(s.gain, 185);
  near(s.acbAfter, 1665);
  near(r.byYear[2025].taxable, 92.5);
});

test('return of capital reduces ACB; excess over ACB is a gain and ACB floors at zero', () => {
  const r = analyze([T('2025-01-02', 'ABC', 'buy', 10, 10), T('2025-03-03', 'ABC', 'roc', 0, 0, 0, 30), T('2025-04-03', 'ABC', 'roc', 0, 0, 0, 100)]);
  near(r.rows[1].acbAfter, 70);
  near(r.rows[2].gain, 30);
  assert.equal(r.rows[2].acbAfter, 0);
  near(r.byYear[2025].net, 30);
});

test('reinvested distribution adds units and cost; phantom gain adds cost only', () => {
  const r = analyze([T('2025-01-02', 'ABC', 'buy', 100, 10), T('2025-06-02', 'ABC', 'drip', 2, 12.5), T('2025-12-31', 'ABC', 'cgd', 0, 0, 0, 40)]);
  assert.equal(r.rows[1].unitsAfter, 102);
  near(r.rows[1].acbAfter, 1025);
  assert.equal(r.rows[2].unitsAfter, 102);
  near(r.rows[2].acbAfter, 1065);
});

test('superficial loss, full: RY.TO loss of 347.48 denied and added to ACB', () => {
  const r = analyze([
    T('2024-05-06', 'RY.TO', 'buy', 40, 140.2, 9.99), T('2024-10-15', 'RY.TO', 'buy', 20, 166.35, 9.99),
    T('2025-04-08', 'RY.TO', 'sell', 30, 138, 9.99), T('2025-04-22', 'RY.TO', 'buy', 30, 141.1, 9.99),
  ]);
  const s = r.rows[2];
  near(s.acbRemoved, 4477.49);
  near(s.rawGain, -347.48);
  assert.ok(s.superficial);
  near(s.denied, 347.48);
  near(s.gain, 0);
  near(s.acbAfter, 4824.97);
  near(r.rows[3].acbAfter, 9067.96);
});

test('superficial loss, partial: 40 of 100 units repurchased and held', () => {
  const r = analyze([T('2025-01-02', 'ABC', 'buy', 100, 10), T('2025-03-03', 'ABC', 'sell', 100, 8), T('2025-03-13', 'ABC', 'buy', 40, 8)]);
  near(r.rows[1].denied, 80);
  near(r.rows[1].gain, -120);
  near(r.rows[2].acbAfter, 400);
});

test('not superficial when the repurchased units are gone again 30 days after the sale', () => {
  const r = analyze([
    T('2025-01-02', 'ABC', 'buy', 100, 10), T('2025-03-03', 'ABC', 'sell', 100, 8),
    T('2025-03-10', 'ABC', 'buy', 100, 8), T('2025-03-20', 'ABC', 'sell', 100, 8),
  ]);
  assert.equal(r.rows[1].superficial, false);
  near(r.rows[1].gain, -200);
});

test('buy 31 days after a loss sale is outside the window', () => {
  const r = analyze([T('2025-01-02', 'ABC', 'buy', 100, 10), T('2025-03-03', 'ABC', 'sell', 100, 8), T('2025-04-03', 'ABC', 'buy', 100, 8)]);
  assert.equal(r.rows[1].superficial, false);
});

test('XEQT sale: 7205.90 ACB over 254 units, 100 sold at 35.10 gains 673.03', () => {
  const r = analyze([
    T('2024-03-04', 'XEQT', 'buy', 150, 27.4), T('2024-09-10', 'XEQT', 'buy', 100, 29.85), T('2024-12-31', 'XEQT', 'cgd', 0, 0, 0, 38.5),
    T('2025-03-28', 'XEQT', 'drip', 4, 31.2), T('2025-06-27', 'XEQT', 'roc', 0, 0, 0, 52.4), T('2025-11-12', 'XEQT', 'sell', 100, 35.1),
  ]);
  near(r.rows[4].acbAfter, 7205.9);
  near(r.rows[5].acbRemoved, 2836.97);
  near(r.rows[5].gain, 673.03);
  near(r.byYear[2025].taxable, 336.52);
  near(r.positions[0].acb, 4368.93);
});

test('losses net against gains in the same tax year; inclusion rate is editable', () => {
  const r = analyze([T('2025-01-02', 'A', 'buy', 10, 10), T('2025-02-02', 'A', 'sell', 10, 30), T('2025-01-02', 'B', 'buy', 10, 10), T('2025-08-02', 'B', 'sell', 10, 5)], 25);
  near(r.byYear[2025].gains, 200);
  near(r.byYear[2025].losses, -50);
  near(r.byYear[2025].net, 150);
  near(r.byYear[2025].taxable, 37.5);
});

test('empty list, selling more than held, and junk rows do not break anything', () => {
  assert.deepEqual(analyze([]).rows, []);
  const r = analyze([T('2025-01-02', 'A', 'buy', 5, 10), T('2025-02-02', 'A', 'sell', 8, 12), T('bad', 'A', 'buy', 1, 1), T('2025-02-02', '', 'buy', 1, 1)]);
  assert.equal(r.rows.length, 2);
  assert.equal(r.warnings.length, 1);
  near(r.rows[1].gain, 10);
});

test('CSV rows map to transactions with friendly type names', () => {
  const t = txFromRows([['Date', 'Security', 'Type', 'Units', 'Price', 'Fees', 'Amount'], ['2025-01-02', 'xeqt', 'Purchase', '10', '$27.40', '0', ''], ['2025-01-03', 'xeqt', 'junk', '1', '1', '0', '']]);
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { date: '2025-01-02', sec: 'XEQT', type: 'buy', units: 10, price: 27.4, fees: 0, amount: 0 });
});
