# Eleven-exchange portfolio

## Goal

Add eight read-only sources to the local portfolio and offline example. Keep the existing permission gate, decimal valuation, partial results and local credential boundary.

## Decisions

The following inventory describes the installed TypeScript declarations and the read routes in their compiled clients. A failed, missing or ambiguous permission response yields an unverified warning. A known write grant stops all further reads for that exchange.

| Exchange and pinned SDK | Local credentials and permission decision | Read methods and coverage |
| --- | --- | --- |
| OKX · okx-api 3.4.0 | Key, secret, passphrase. Verify read in getAccountConfiguration().perm, block trade and withdraw. | getBalance (trading cash), getBalances (funding), getTickers, getFillsHistory (spot, bill ID cursor, up to 90 days), getDepositHistory and getWithdrawalHistory (timestamp cursors). |
| Bitget · bitget-api 3.4.1 | Key, secret, passphrase. V3 getAccountInfo checks permType and permissions for write, trading, withdrawal and transfer access. | Unified getBalances, getFundingAssets, spot getTickers, getTradeFills (cursor), getDepositRecords and getWithdrawRecords (order ID cursor). Classic-only accounts may lack V3 access. |
| KuCoin · kucoin-api 2.8.1 | Key, secret, passphrase. Verify General in getApikeyInfo().data.permission. | getBalances (main/trade), getTickers, getHFFilledOrders (lastId, detected held/seen pairs, latest seven days), getDeposits and getWithdrawals (page number). Sold or delisted pairs can be absent. |
| Coinbase · coinbase-api 1.6.0 | CDP key name and signing PEM. getApiKeyPermissions requires can_view with can_trade and can_transfer disabled. | getAccounts (available plus held, cursor), getPublicProducts (spot), getFills (cursor). Advanced Trade exposes no deposit or withdrawal history method. |
| Gate.io · gateio-api 1.9.0 | Key and secret. getAccountMainKeys lists main-account key grants. An exact key match with exclusively read_only grants verifies access. Masked or missing matches remain unverified. | getSpotAccounts, getSpotTicker, getSpotTradingHistory (account trades, page), getDepositRecords and getWithdrawalRecords (offset). |
| BitMart · bitmart-api 2.5.1 | Key, secret, memo. getAccountInfoV1 checks permissions on the is_current row. | getSpotWalletBalanceV1, getSpotTickersV3, getSpotAccountTradesV4 (POST query), getDepositWithdrawHistoryV2 (deposit and withdraw records). Bounded time queries can omit ties on full pages. The npm deprecation notice says SDK maintenance ended and BitMart announced an orderly shutdown planned by January 31, 2027. |
| HTX · @siebly/htx-api 1.2.1 | Key and secret. getUserUid supplies the UID for getSubUserApiKey, which queries own or sub-user key information. Verify readOnly on the matching accessKey. | getAccounts, getAccountBalance (spot), getTickers, getMatchResults (48-hour windows, ID cursor, up to 120 days), getDepositWithdrawHistory (descending ID). |
| Hyperliquid · @siebly/hyperliquid-api 1.2.0 | Public-address-only. Accept a 0x-prefixed 40-hex-digit wallet address. | Public info queries getSpotBalances, getUserAbstraction, getPerpAccountSummary (separate default DEX equity only), getSpotMetadata, getAllMids, getUserFillsByTime and getUserNonFundingLedgerUpdates. Deposit/withdraw ledger events enter funding history. Other single-asset ledger changes retain their event type. Time pagination, at most 2,000 rows per response and 10,000 retained fills. |

### HTTP route inventory

All routes below use GET unless marked POST. Paths share the prefix in their row.

| Exchange | Prefix | Routes |
| --- | --- | --- |
| OKX | `/api/v5/` | `account/config`, `account/balance`, `asset/balances`, `market/tickers`, `trade/fills-history`, `asset/deposit-history`, `asset/withdrawal-history` |
| Bitget | `/api/v3/` | `account/info`, `account/assets`, `account/funding-assets`, `market/tickers`, `trade/fills`, `account/deposit-records`, `account/withdrawal-records` |
| KuCoin | `/api/v1/` | `user/api-key`, `accounts`, `market/allTickers`, `hf/fills`, `deposits`, `withdrawals` |
| Coinbase | `/api/v3/brokerage/` | `key_permissions`, `accounts`, `market/products`, `orders/historical/fills` |
| Gate.io | `/api/v4/` | `account/main_keys`, `spot/accounts`, `spot/tickers`, `spot/my_trades`, `wallet/deposits`, `wallet/withdrawals` |
| BitMart | `/` | `uapi-key/v1/account/info`, `spot/v1/wallet`, `spot/quotation/v3/tickers`, POST `spot/v4/query/trades`, `account/v2/deposit-withdraw/history` |
| HTX | `/` | `v2/user/uid`, `v2/user/api-key`, `v1/account/accounts`, `v1/account/accounts/{accountId}/balance`, `market/tickers`, `v1/order/matchresults`, `v1/query/deposit-withdraw` |
| Hyperliquid | `/` | POST `info` with `spotClearinghouseState`, `userAbstraction`, `clearinghouseState`, `spotMeta`, `allMids`, `userFillsByTime` or `userNonFundingLedgerUpdates` |

BitMart's V2 funding request declaration labels the optional times in snake case. Its compiled client forwards the parameters unchanged. Use the camel-case wire names documented for the HTTP endpoint. [BitMart spot reference](https://developer-pro.bitmart.com/en/spot/#get-deposit-and-withdraw-history-keyed)

The registry declares required local fields per exchange and instantiates a client only for a complete set. Read only the project .env for credentials. Parse quoted multiline values and expand literal backslash-n only in the Coinbase PEM. Use the SDK default hosts, 10-second HTTP timeout, zero redirects and disable SDK request tracing before import.

Use the configured 1–365 day lookback, 1–20 pages per stream/window and 200 shared history requests per exchange. Apply tighter exchange retention bounds, stop on repeated cursors, filter by snapshot time and keep earlier pages after later failures. Return normalized fields and fixed error messages.

## Acceptance criteria

Configured, blocked and failed exchanges have individual cards. One closed, keyboard-accessible summary lists unconfigured exchanges and their missing fields on desktop and at 390px. The demo supplies invented holdings and history on all eleven exchanges. Both builds have zero credential inputs. The source guard checks explicit SDK read methods and rejects computed access. The demo guard rejects all eleven exchanges' endpoints and credential markers.

## Test plan

Mock permission decisions, data, pagination and failures for each adapter. Check valuation, read-only client construction, incomplete credential sets, local PEM parsing, demo coverage and guard rejection. Run npm ci, typecheck, tests, both builds, demo inspection and npm audit. Validate the responsive exchange summary with local data.
