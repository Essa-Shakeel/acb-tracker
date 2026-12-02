// UI wiring for ACB Tracker (Canada).
import { $, h, money, num, pct, kpis, table, rowEditor, readForm, parseCSV, toCSV, download, readFile, store, ready } from './ui.js';
import { barChart } from './chart.js';
import { analyze, txFromRows } from './calc.js';

const saved = store('acb-tracker');
const T = (date, sec, type, units, price, fees = 0, amount = 0) => ({ date, sec, type, units, price, fees, amount });
const EXAMPLE = [
  T('2024-03-04', 'XEQT', 'buy', 150, 27.4),
  T('2024-05-06', 'RY.TO', 'buy', 40, 140.2, 9.99),
  T('2024-09-10', 'XEQT', 'buy', 100, 29.85),
  T('2024-10-15', 'RY.TO', 'buy', 20, 166.35, 9.99),
  T('2024-12-31', 'XEQT', 'cgd', 0, 0, 0, 38.5),
  T('2025-03-28', 'XEQT', 'drip', 4, 31.2),
  T('2025-04-08', 'RY.TO', 'sell', 30, 138, 9.99),
  T('2025-04-22', 'RY.TO', 'buy', 30, 141.1, 9.99),
  T('2025-06-27', 'XEQT', 'roc', 0, 0, 0, 52.4),
  T('2025-11-12', 'XEQT', 'sell', 100, 35.1),
  T('2026-02-09', 'RY.TO', 'sell', 25, 171.6, 9.99),
  T('2026-06-18', 'XEQT', 'buy', 80, 36.15),
  T('2026-11-05', 'XEQT', 'sell', 60, 38.25),
];
const TYPE_LABEL = { buy: 'Buy', sell: 'Sell', roc: 'Return of capital', drip: 'Reinvested distribution', cgd: 'Phantom gain distribution' };

const editor = rowEditor($('#txs'), {
  columns: [
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'sec', label: 'Security', type: 'text', placeholder: 'XEQT' },
    { key: 'type', label: 'Type', type: 'select', options: Object.entries(TYPE_LABEL) },
    { key: 'units', label: 'Units', type: 'number', min: 0 },
    { key: 'price', label: 'Price ($)', type: 'number', min: 0 },
    { key: 'fees', label: 'Fees ($)', type: 'number', min: 0 },
    { key: 'amount', label: 'Amount ($)', type: 'number', min: 0 },
  ],
  rows: saved.get(EXAMPLE),
  blank: T('2026-01-02', '', 'buy', 0, 0),
  addLabel: '+ Add transaction',
  onChange: () => render(),
});

const inclusion = () => readForm($('#inputs')).inclusion;

function render() {
  const txs = editor.get();
  saved.set(txs);
  const inc = inclusion();
  const r = analyze(txs, inc);
  const years = Object.keys(r.byYear).sort();
  const sum = (k) => years.reduce((s, y) => s + r.byYear[y][k], 0);
  const denied = r.rows.reduce((s, x) => s + x.denied, 0);
  const sups = r.rows.filter((x) => x.superficial);

  kpis($('#kpis'), [
    { label: 'Net capital gains, all years', value: money(sum('net')), tone: sum('net') >= 0 ? 'main' : 'bad' },
    { label: `Taxable at ${num(inc, 0)}%`, value: money(sum('taxable')) },
    { label: 'Superficial loss denied', value: money(denied), tone: denied > 0 ? 'warn' : '' },
    { label: 'Transactions', value: num(r.rows.length) },
  ]);

  $('#verdict').textContent = r.rows.length
    ? `${num(r.positions.length)} securities, ${num(r.rows.length)} transactions. ${sups.length ? `${sups.length} sale${sups.length > 1 ? 's were' : ' was'} flagged as a superficial loss.` : 'No superficial losses found.'}`
    : 'Add transactions or load the example to see your adjusted cost base.';
  $('#warn').replaceChildren(...r.warnings.map((w) => h('p', { class: 'note', text: w })), ...sups.map((x) => h('p', { class: 'note', text: `${x.date} ${x.sec}: loss of ${money(-x.rawGain)} on ${num(x.units, 4)} units. ${money(x.denied)} is denied and added to the ACB of the repurchased units.` })));

  table($('#years'), ['Tax year', 'Gains', 'Allowed losses', 'Net', `Taxable (${num(inc, 0)}%)`],
    years.map((y) => [y, money(r.byYear[y].gains), money(r.byYear[y].losses), money(r.byYear[y].net), money(r.byYear[y].taxable)]), { num: [1, 2, 3, 4] });
  if (years.length) barChart($('#chart'), { labels: years, series: [{ name: 'Net capital gain', data: years.map((y) => r.byYear[y].net) }], y: (v) => money(v, 0) });

  table($('#pos'), ['Security', 'Units held', 'Total ACB', 'ACB per unit'],
    r.positions.map((p) => [p.sec, num(p.units, 4), money(p.acb), money(p.perUnit, 4)]), { num: [1, 2, 3] });

  table($('#ledger'), ['Date', 'Security', 'Type', 'Units', 'Price', 'Gain / loss', 'Units after', 'ACB after', 'ACB / unit', 'Note'],
    r.rows.map((x) => [x.date, x.sec, TYPE_LABEL[x.type], num(x.units, 4), x.price ? money(x.price) : '', x.type === 'sell' || x.gain ? money(x.gain) : '', num(x.unitsAfter, 4), money(x.acbAfter), money(x.perUnit, 4), x.note]),
    { num: [3, 4, 5, 6, 7, 8], tall: true, highlight: r.rows.map((x, i) => (x.superficial ? i : -1)).filter((i) => i >= 0) });

  $('#next').textContent = r.rows.length
    ? 'Check each superficial loss against your broker statements. Report the net gain for each tax year on Schedule 3 of your T1, and keep this table with your records.'
    : 'Enter your buys, sells and distributions in date order. The tool sorts them for you.';
}

function csvOut() {
  const r = analyze(editor.get(), inclusion());
  download('acb-ledger.csv', toCSV([
    ['date', 'security', 'type', 'units', 'price', 'fees', 'amount', 'proceeds', 'acb_removed', 'gain_loss_allowed', 'denied_loss', 'units_after', 'acb_after', 'note'],
    ...r.rows.map((x) => [x.date, x.sec, x.type, x.units, x.price, x.fees, x.amount, x.proceeds.toFixed(2), x.acbRemoved.toFixed(2), x.gain.toFixed(2), x.denied.toFixed(2), x.unitsAfter, x.acbAfter.toFixed(2), x.note]),
  ]));
}
const apply = (text) => { const t = txFromRows(parseCSV(text)); if (t.length) editor.set(t); };

$('[name=inclusion]').addEventListener('input', render);
$('#example').addEventListener('click', () => editor.set(EXAMPLE));
$('#clear').addEventListener('click', () => { saved.clear(); $('#paste').value = ''; editor.set([]); });
$('#export').addEventListener('click', csvOut);
$('#apply').addEventListener('click', () => apply($('#paste').value));
$('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) { const t = await readFile(f); $('#paste').value = t; apply(t); } });

render();
ready();
