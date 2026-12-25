import type { MainClient } from "binance";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import {
  amount,
  canonical,
  cursorPages,
  finishHistory,
  guarded,
  historyBudget,
  iso,
  optional,
  sum,
  transaction,
  windows,
} from "../core/common.js";
import { binancePermissions } from "../core/permissions.js";
export type BinanceClient = Pick<
  MainClient,
  | "getApiKeyPermissions"
  | "getAccountInformation"
  | "getFundingAsset"
  | "getDepositHistory"
  | "getWithdrawHistory"
  | "getAccountTradeList"
  | "getExchangeInfo"
  | "getSymbolPriceTicker"
>;
export class BinanceAdapter implements ExchangeAdapter {
  readonly id = "binance" as const;
  constructor(private client: BinanceClient) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => binancePermissions({ ...(await c.getApiKeyPermissions()) }),
      async (data) => {
        const account = await c.getAccountInformation({
          omitZeroBalances: true,
        });
        data.balances = account.balances.map((b) => ({
          exchange: this.id,
          account: "Spot",
          asset: canonical(b.asset),
          amount: sum(b.free, b.locked),
        }));
        const funding = await optional(
          data,
          "Funding balance",
          () => c.getFundingAsset({}),
          [],
        );
        data.balances.push(
          ...funding.map((b) => ({
            exchange: this.id,
            account: "Funding",
            asset: canonical(b.asset),
            amount: sum(b.free, b.locked, b.freeze, b.withdrawing),
          })),
        );
        data.warnings.push(
          "Covers Spot and available Funding balances. Futures, margin, earn and subaccounts are excluded.",
        );
        const info = await optional(
          data,
          "Public pair metadata",
          () => c.getExchangeInfo(),
          null,
        );
        const tickers = await optional(
          data,
          "Public prices",
          () => c.getSymbolPriceTicker(),
          [],
        );
        const tickerMap = new Map(
          (Array.isArray(tickers) ? tickers : [tickers]).map((t) => [
            t.symbol,
            t.price,
          ]),
        );
        for (const pair of info?.symbols ?? []) {
          const price = tickerMap.get(pair.symbol);
          if (price)
            data.prices.push({
              base: canonical(pair.baseAsset),
              quote: canonical(pair.quoteAsset),
              price: amount(price),
              source: "Binance spot",
            });
        }
        const budget = historyBudget(options, data, 250);
        for (const kind of ["deposit", "withdrawal"] as const) {
          await optional(
            data,
            `${kind} history`,
            async () => {
              for (const window of windows(options, 90)) {
                await cursorPages(
                  options,
                  data,
                  `Binance ${kind}`,
                  async (cursor) => {
                    await budget();
                    const offset = Number(cursor ?? 0);
                    if (kind === "deposit") {
                      const rows = await c.getDepositHistory({
                        ...window,
                        offset,
                        limit: 1000,
                      });
                      return {
                        rows: rows.map((r) =>
                          transaction(this.id, "deposits", {
                            id: r.id ?? r.txId,
                            account: "Spot / Funding",
                            time: iso(r.insertTime),
                            kind,
                            asset: canonical(r.coin),
                            amount: amount(r.amount),
                            status: String(r.status),
                          }),
                        ),
                        next:
                          rows.length === 1000
                            ? String(offset + 1000)
                            : undefined,
                      };
                    }
                    const rows = await c.getWithdrawHistory({
                      ...window,
                      offset,
                      limit: 1000,
                    });
                    return {
                      rows: rows.map((r) =>
                        transaction(this.id, "withdrawals", {
                          id: r.id,
                          account: "Spot / Funding",
                          time: iso(
                            Date.parse(r.applyTime.replace(" ", "T") + "Z"),
                          ),
                          kind,
                          asset: canonical(r.coin),
                          amount: amount(r.amount),
                          fee: amount(r.transactionFee),
                          feeAsset: canonical(r.coin),
                          status: String(r.status),
                        }),
                      ),
                      next:
                        rows.length === 1000
                          ? String(offset + 1000)
                          : undefined,
                    };
                  },
                  (row) => data.history.push(row),
                );
              }
            },
            undefined,
          );
        }
        const assets = new Set([
          ...data.balances.filter((b) => b.amount !== "0").map((b) => b.asset),
          ...data.history.map((t) => t.asset),
        ]);
        const candidates = (info?.symbols ?? []).filter(
          (p) =>
            assets.has(canonical(p.baseAsset)) &&
            ["USDT", "USDC", "BTC", "FDUSD", "EUR"].includes(p.quoteAsset),
        );
        const selected = candidates.slice(0, options.maxSymbols);
        data.warnings.push(
          `Trades cover only ${selected.length} detected held/seen-asset symbols, capped at ${options.maxSymbols}. Sold assets and other quote pairs can be missing. History is scanned newest first in daily windows with a 200-request budget.`,
        );
        await optional(
          data,
          "Spot trades",
          async () => {
            // Daily windows respect Binance's maximum time range. Follow full pages by ID only.
            for (const window of windows(options, 1)) {
              for (const pair of selected) {
                await cursorPages(
                  options,
                  data,
                  `Binance trades ${pair.symbol}`,
                  async (cursor) => {
                    await budget();
                    const rows = await c.getAccountTradeList(
                      cursor
                        ? {
                            symbol: pair.symbol,
                            fromId: Number(cursor),
                            limit: 1000,
                          }
                        : { symbol: pair.symbol, ...window, limit: 1000 },
                    );
                    const inWindow = rows.filter(
                      (r) =>
                        r.time >= window.startTime && r.time <= window.endTime,
                    );
                    return {
                      rows: inWindow,
                      next:
                        rows.length === 1000 &&
                        rows.every((r) => r.time <= window.endTime)
                          ? String(Math.max(...rows.map((r) => r.id)) + 1)
                          : undefined,
                    };
                  },
                  (r) =>
                    data.history.push(
                      transaction(this.id, "trades", {
                        id: `${pair.symbol}:${r.id}`,
                        account: "Spot",
                        time: iso(r.time),
                        kind: "trade",
                        asset: canonical(pair.baseAsset),
                        amount: amount(r.qty),
                        pair: `${canonical(pair.baseAsset)}/${canonical(pair.quoteAsset)}`,
                        side: r.isBuyer ? "buy" : "sell",
                        price: amount(r.price),
                        cost: amount(r.quoteQty),
                        fee: amount(r.commission),
                        feeAsset: canonical(r.commissionAsset),
                      }),
                    ),
                );
              }
            }
          },
          undefined,
        );
        finishHistory(data, options);
      },
    );
  }
}
