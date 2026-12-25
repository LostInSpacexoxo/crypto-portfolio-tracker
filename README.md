# crypto-portfolio-tracker

A self-hosted, read-only view of crypto holdings on Binance, Bybit, Kraken, OKX, Bitget, KuCoin, Coinbase, Gate.io, BitMart, HTX and Hyperliquid. It shows combined and per-exchange balances, estimated USD value, allocation and recent transaction history. The browser has no key fields or trading controls. Credentials stay on the local server.

Written from scratch and licensed under MIT. The idea was inspired by Pécule; no Pécule code, text or design was used.

The author helps maintain the Siebly exchange SDKs used here. This project is not an official Siebly product.

## Run locally

Requires Node.js 24 or newer and npm.

```sh
npm ci
cp .env.example .env
chmod 600 .env
# Edit .env locally and enter read-only keys for the exchanges you use.
npm run build
npm start
```

Open <http://127.0.0.1:8787>. Leave unused exchange credentials blank. Set every field listed for each exchange you use. Unconfigured exchanges share one expandable row showing the missing field names. Restart the server after changing `.env`.

The app loads only the `.env` beside this project's `package.json`. Credentials inherited from the shell are not used. Do not put keys in frontend files, build settings or a hosted demo.

For a local example without keys:

```sh
npm run build
DEMO_MODE=1 npm start
```

The visible **Example data** banner identifies invented holdings, transactions and prices. This mode does not construct SDK clients or call exchanges.

## Create read-only keys

Use a separate key for this app. Keep your secret private and apply IP restrictions where available.

- **Binance:** open API Management and create a key. Enable only **Enable Reading**. Disable spot/margin trading, futures, options, transfers and withdrawals. This app checks the API restriction flags, including FIX and portfolio-margin trading flags.
- **Bybit:** create an API key with **Read-Only** permission. Leave wallet withdrawal and account/subaccount transfer permissions disabled. The app checks `readOnly` and the wallet permission list. A read-only key can still have a spot permission category; the read-only flag determines whether that category allows writes.
- **Kraken:** enable **Query Funds**, **Query Open/Closed Orders & Trades**, and **Query Ledger Entries**. Leave trading, order cancellation, transfers, staking and withdrawal rights disabled. The app explicitly accepts query permissions, including `query-closed-trades`. Other permissions containing modify/create/cancel/close/withdraw/transfer/earn/stake cause refusal. Unknown non-query permissions produce a notice; review them in Kraken.

| Exchange | Local variables | Required access and verification |
| --- | --- | --- |
| Binance, Bybit, Kraken | `BINANCE_API_KEY` / `BINANCE_API_SECRET`, `BYBIT_API_KEY` / `BYBIT_API_SECRET`, `KRAKEN_API_KEY` / `KRAKEN_API_SECRET` | Use the read settings above. |
| OKX | `OKX_API_KEY`, `OKX_API_SECRET`, `OKX_API_PASSPHRASE` | Select **Read**. The account configuration reports `perm`. Trade, withdraw or transfer blocks the key. |
| Bitget | `BITGET_API_KEY`, `BITGET_API_SECRET`, `BITGET_API_PASSPHRASE` | Select read-only unified-account access. The V3 check accepts `read_only`, `read-only` or `readonly` and checks the permission list. Write mode or trade, withdrawal, transfer or copy-trading grants block access. |
| KuCoin | `KUCOIN_API_KEY`, `KUCOIN_API_SECRET`, `KUCOIN_API_PASSPHRASE` | Select **General** only. The API key info check rejects Spot, Margin, Futures, Earn, transfer and withdrawal grants. |
| Coinbase | `COINBASE_KEY_NAME`, `COINBASE_PRIVATE_KEY` | Enter the full CDP key name and its PEM signing key. Select **View** only. `can_view` must be true and both `can_trade` and `can_transfer` must be false. |
| Gate.io | `GATE_API_KEY`, `GATE_API_SECRET` | Use read-only spot and wallet access. The main-account key list must identify the exact key and report `read_only: true` for every grant. A masked key or unavailable list leaves permissions unverified. |
| BitMart | `BITMART_API_KEY`, `BITMART_API_SECRET`, `BITMART_API_MEMO` | Use read-only access and the memo associated with that key. The account info check reads `permissions` on the single `is_current` entry. Trading, withdrawal and transfer grants block access. |
| HTX | `HTX_API_KEY`, `HTX_API_SECRET` | Select **Read** only. The UID and API key queries check for `readOnly` on the matching key. Trade, withdraw and transfer block access. A masked key or unavailable lookup leaves permissions unverified. |
| Hyperliquid | `HYPERLIQUID_ADDRESS` | Enter a public wallet address (0x and 40 hex digits). The status is **public-address-only**. This integration never needs a private key. |

The Coinbase PEM accepts literal `\n` line breaks or a quoted multiline value in the local `.env`. Leave the fields for unused exchanges empty.

Permission checks happen before private balance/history reads. A key identified as write-enabled is **refused** and produces a prominent warning for that exchange; other exchanges still load. If the permission request fails or its response cannot be interpreted, balances can still load with a visible **unverified** warning. This fallback does not prove that the key is safe. Confirm its settings yourself. Never add write permissions to make a history endpoint work.

## Coverage and limits

| Exchange | Balances                                                                                                                                                             | History and exclusions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Binance  | Spot free + locked; optional Funding free + locked + frozen + withdrawing amounts                                                                                    | Deposits and withdrawals use offset pagination in windows of at most 90 days. Trades require a symbol: discover held/seen assets paired with USDT, USDC, BTC, FDUSD or EUR and validate against public exchange information. Scan daily windows newest first and follow full trade pages with `fromId`. Sold assets, delisted pairs and other quote assets can be missed. Futures, margin, earn and subaccounts are excluded.                                                                                    |
| Bybit    | UNIFIED wallet balances; fall back to classic SPOT on failure; optional FUND                                                                                         | Deposits/withdrawals use windows shorter than 30 days, spot executions shorter than 7 days, all with cursors. Every response's `retCode` is checked. Classic Spot executions may be unsupported. Earn, other wallets and subaccounts are excluded. Wallet balances are not net equity: liabilities, unrealised derivative P/L and margin positions are not valued.                                                                                                                                               |
| Kraken   | Spot balances; public asset metadata maps codes such as XXBT to BTC; returned .S/.F/.M balances retain their account suffix and aggregate under the underlying asset | Cursor-paginated ledger and trades, with the SDK's default 50-row pages. **Query Ledger Entries** is required for ledger data. Funding status endpoints may require unsuitable permissions; failures fall back to deposit/withdrawal ledger entries. If a funding event kind is present in the returned ledger, that ledger stream takes precedence over status records. Pending/status-only records can therefore be missing. Futures, separate earn products, subaccounts and additional wallets are excluded. |
| OKX | Trading-account cash balances and optional Funding wallet | Spot fills for up to 90 days, deposits and withdrawals. Full funding pages use timestamp boundaries, so records sharing a boundary can be missing. |
| Bitget | V3 Unified balances and optional Funding wallet | Spot fills in seven-day windows, deposit and withdrawal records in 30-day windows, up to 90 days. Availability depends on unified-account support. |
| KuCoin | Main and trade accounts | Fills for detected spot symbols in the latest seven days. The symbol cap and sold or delisted assets can limit coverage. Deposits and withdrawals use numbered pages. |
| Coinbase | Advanced Trade available and held balances | Cursor-paginated fills. Advanced Trade exposes no deposit or withdrawal history method. |
| Gate.io | Available and locked spot balances | Personal spot trades, wallet deposits and withdrawals, with page and offset limits. |
| BitMart | Available and frozen spot balances | Spot fills and separate deposit and withdrawal queries. Full pages use time boundaries. Equal timestamps can limit completeness. |
| HTX | Working spot accounts, including frozen balances | Match results in windows of up to 48 hours over the latest 120 days. Deposits and withdrawals use descending IDs. |
| Hyperliquid | Spot clearinghouse and separate default-DEX perp equity where applicable | Spot metadata maps indexed markets to mid prices. Unified and portfolio-margin collateral counts once. Fills and non-funding ledger events use time pagination, including deposits, withdrawals and transfers with an identifiable asset amount. The venue retains at most 10,000 fills. Ledger summaries without a single asset amount, staking balances and additional DEX equity are excluded. |

**BitMart availability.** The npm deprecation notice for `bitmart-api@2.5.1` says the SDK is no longer maintained and BitMart announced a planned orderly shutdown by **January 31, 2027**. Service availability may change before that date. [Package notice](https://www.npmjs.com/package/bitmart-api/v/2.5.1)

Optional funding accounts, history streams and public prices can fail without hiding successfully loaded balances. An account-balance failure produces a per-exchange error. Errors are fixed, sanitised messages; raw SDK responses and exception details are never sent to the browser or logged. Addresses, account identifiers and raw permission responses are not part of the output.

History is bounded, not a complete account archive. The server applies a shared **200 history-request budget per exchange per snapshot**, plus page and symbol caps. Busy accounts or Binance's per-symbol daily scans may hit the budget well before the full lookback is covered. The UI shows incomplete-history notices. Successful pages are kept if a later page fails. Requests are sequential within each exchange, with a 250 ms delay for history calls on all exchanges except Kraken, which uses 1,100 ms; each HTTP request has a 10-second timeout and redirects are disabled. Exchange limits can still reject requests; the app does not retry them in a loop.

Snapshots are loaded on demand, coalesced across simultaneous browser requests and cached for 60 seconds after completion. Refresh within that minute returns the cached snapshot. Initial history loading can take several minutes. No balance/history database is written to disk.

History rows preserve source amounts, timestamps, fees and available statuses. Withdrawal status records can have positive amounts; ledger withdrawals may be negative. Trades and ledger entries can represent the same event. Do not sum history rows as cash flow. Numeric exchange status codes are shown unchanged. This app does not calculate cost basis, realised gains or tax reports.

### Valuation

Calculations use `decimal.js` with 40 significant digits. Amounts and USD estimates are strings in the API; the UI rounds displayed currency to two decimal places. Prices come from public spot tickers and asset/pair metadata, with direct, inverse and bridged paths (including BTC). The first available path is used; there is no cross-exchange average or liquidity check. Price sources are visible in the UI.

Observed USD paths take precedence. USDT, USDC, FDUSD and DAI without an observed USD path are approximated at **1 USD**; depegs may make this inaccurate. Unpriced holdings stay visible and are excluded from totals and allocation. Totals include only returned balances, and may be incomplete even when priced. Negative balances are preserved; allocation can be misleading for borrowing accounts and is zero if the total is nonpositive. This is a holdings view, not a net-worth statement. USD is the only reporting currency; EUR holdings can be priced through available public pairs.

### Configuration

| Setting               | Default     | Range / meaning                                                                       |
| --------------------- | ----------- | ------------------------------------------------------------------------------------- |
| `HOST`                | `127.0.0.1` | Bind address; localhost by default                                                    |
| `PORT`                | `8787`      | 1–65535                                                                               |
| `HISTORY_DAYS`        | `90`        | 1–365                                                                                 |
| `HISTORY_MAX_PAGES`   | `5`         | 1–20 pages per stream/window; Kraken ledger/trades each have a single lookback window |
| `BINANCE_MAX_SYMBOLS` | `20`        | 1–50 detected symbols on Binance and KuCoin, in metadata order                                     |
| `DEMO_MODE`           | `0`         | Set to `1` for local example data                                                     |

Nonsecret settings may be overridden by the process environment. Invalid numeric settings stop startup. The example `.env` contains empty credentials, never sample keys.

## Security and privacy

The app never calls order, transfer, withdrawal or other write SDK methods. Some exchange read endpoints use HTTP POST, including Binance Funding and Kraken private queries. A source guard checks forbidden write-call names and an allowlist of SDK methods. This check is a maintenance guard, not a substitute for read-only keys.

Keep `.env` out of backups or shares that other people can access. It is gitignored; keys never enter the demo build. SDK HTTP trace flags are disabled before client imports because tracing can expose signed requests. The Vite build does not load environment files. The app logs only fixed startup messages and a port number.

The server binds to loopback by default, rejects unexpected Host/Origin headers, omits cross-origin access headers and sends `no-store` responses. It has no login or TLS and is intended for a trusted local machine. Other users/processes on that machine may access it. If you deliberately change `HOST`, use a specific trusted interface address and provide access control and TLS outside the app. A wildcard bind still accepts only its configured host plus loopback host names; arbitrary host names are not accepted. Do not expose it directly to the public internet. Keep the system clock accurate for signed exchange requests.

The JSON API provides `GET /api/portfolio` (full snapshot) and `GET /api/history?page=1` (50 records per page). No API endpoint changes credentials or exchange state.

## Static demo

```sh
npm run build:demo
npm run check:demo
```

`dist-demo/` is a static build of the same UI with invented embedded data. It has a visible Example data banner, no key inputs and no API/exchange calls. Vite uses `base: './'`, so assets work beneath a GitHub Pages project subpath. No CDN fonts, scripts or images are used.

`.github/workflows/pages.yml` contains a build and Pages deployment workflow for future use with GitHub Pages configured to use Actions. It builds only the static example. Do not add exchange credentials to that workflow. No remote, publication or deployment is required to develop or run the app locally.

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run build:demo
npm run check:demo
npm run dev
```

npm uses an ignored `.npm-cache/` directory inside the project, so installation does not require a writable home directory.

`dev` builds once and watches the built server; run `npm run build` again after source changes. The test suite uses injected mock SDK clients and local HTTP fixtures only, with no exchange requests or real credentials. It covers normalisation, permissions, history pagination and windows, pricing, partial failures, sanitised errors and HTTP behaviour. The demo checker rejects key fields, exchange host references, credential markers, source maps and non-relative asset URLs.

Runtime SDK versions and the read-method inventory are listed in [the exchange specification](docs/specs/2026-12-25-all-exchanges.md). The original pins are `binance@3.9.0`, `bybit-api@4.10.2` and `@siebly/kraken-api@1.3.1`. The Axios override is `1.22.0`. Changes to the override need a clean install and the test suite. Live account interoperability is not verified by mock tests.

### Adding an exchange

Implement `ExchangeAdapter` from `src/core/types.ts`, taking an injected SDK client. Return explicit balance, history, price and permission objects; do not return raw SDK responses. Use the permission gate and bounded history helpers. Register a server-side factory in `src/exchanges/registry.ts`, extend `ExchangeId`, and add empty local credential placeholders, coverage notes and mock tests. Keep all SDK imports out of `web/` and `src/demo.ts`.

Design decisions and acceptance criteria are recorded in [the v1 specification](docs/specs/2026-12-25-v1.md).

Not financial advice.
