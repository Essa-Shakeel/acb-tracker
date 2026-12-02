# ACB Tracker (Canada)

Adjusted cost base and capital gains for Canadian investors, transaction by transaction.

**Live demo: [essa-shakeel.github.io/acb-tracker/](https://essa-shakeel.github.io/acb-tracker/)**

[![ACB Tracker (Canada) screenshot](assets/preview.png)](https://essa-shakeel.github.io/acb-tracker/)

[![tests](https://github.com/Essa-Shakeel/acb-tracker/actions/workflows/test.yml/badge.svg)](https://github.com/Essa-Shakeel/acb-tracker/actions/workflows/test.yml) ![license: MIT](https://img.shields.io/badge/license-MIT-blue) ![dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen)

Tool #41 of **[Finance 100](https://github.com/Essa-Shakeel/finance-100)**: 100 free, open-source money tools by [Essa Shakeel](https://www.essashakeel.com). Category: Investing.

## Features

- Pooled average ACB per security, with a running table after every transaction
- Handles buys, sells, return of capital, reinvested distributions and phantom capital gains distributions
- Return of capital above the ACB becomes a capital gain and resets the ACB to zero
- Flags superficial losses (30 days before or after, still held after 30 days) and adds the denied loss to the ACB
- Gains, losses and taxable amount by tax year with an editable inclusion rate
- Imports transactions from a CSV file or pasted text and exports the full ledger

## How it works

A buy adds `units x price + fees` to the ACB. A sale removes `ACB x units sold / units held` and the gain is `proceeds - fees - ACB removed`. A superficial loss is denied by `loss x min(sold, bought, still held) / sold` and added back to the ACB.

The full method, assumptions and limits are on the page under **How it works**.

## Run it locally

No build step and no dependencies. It is plain HTML, CSS and JavaScript modules.

```bash
git clone https://github.com/Essa-Shakeel/acb-tracker.git
cd acb-tracker
npx serve .            # or: python -m http.server 8000
```

Then open the URL it prints. Browsers block JavaScript modules on `file://`, so you need a local server rather than double-clicking `index.html`.

## Tests

```bash
node --test "test/*.test.mjs"
```

All the math lives in `js/calc.js` as pure functions with unit tests in `test/`. `js/app.js` connects them to the page, and GitHub Actions runs the tests on every push.

```
index.html        page and inputs
js/calc.js        the finance math (pure, tested)
js/app.js         UI wiring
js/fin.js         shared finance helpers (PMT, NPV, IRR, ...)
js/ui.js          formatting, forms, CSV, local storage
js/chart.js       tiny canvas charts, no libraries
test/             node:test unit tests
```

## Privacy

Everything runs in your browser. No accounts, no tracking, no server: nothing you type leaves your device.

## Disclaimer

This is an educational tool, not financial, tax, legal or investment advice. Check the results against official sources or a qualified professional before you make decisions.

## Contributing

Issues and pull requests are welcome. Keep the zero-dependency approach and add a test for any change to `js/calc.js`.

## License

[MIT](LICENSE) © 2026 [Essa Shakeel](https://www.essashakeel.com)
