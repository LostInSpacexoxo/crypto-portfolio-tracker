import type { RestClientV5 } from "bybit-api";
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
  tradePair,
  transaction,
  windows,
} from "../core/common.js";
import { bybitPermissions } from "../core/permissions.js";
export type BybitClient = Pick<
  RestClientV5,
  | "getQueryApiKey"
  | "getWalletBalance"
  | "getAllCoinsBalance"
  | "getDepositRecords"
  | "getWithdrawalRecords"
  | "getExecutionList"
  | "getTickers"
>;
export function bybitResult<T>(response: { retCode: number; result: T }): T {
  if (response.retCode !== 0) throw new Error("Bybit request rejected");
  return response.result;
}
export class BybitAdapter implements ExchangeAdapter {
  readonly id = "bybit" as const;
  constructor(private client: BybitClient) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => bybitPermissions(bybitResult(await c.getQueryApiKey())),
      async (data) => {
        let accountType: "UNIFIED" | "SPOT" = "UNIFIED";
        let wallet;
        try {
          wallet = bybitResult(await c.getWalletBalance({ accountType }));
        } catch {
          accountType = "SPOT";
          wallet = bybitResult(await c.getWalletBalance({ accountType }));
          data.warnings.push(
            "Unified wallet unavailable; showing classic Spot wallet.",
          );
        }
        data.balances = wallet.list.flatMap((w) =>
          w.coin.map((b) => ({
            exchange: this.id,
            account: accountType,
            asset: canonical(b.coin),
            amount: amount(b.walletBalance),
          })),
        );
        const funding = await optional(
          data,
          "Funding balance",
          async () =>
            bybitResult(await c.getAllCoinsBalance({ accountType: "FUND" })),
          null,
        );
        data.balances.push(
          ...(funding?.balance ?? []).map((b) => ({
            exchange: this.id,
            account: "Funding",
            asset: canonical(b.coin),
            amount: amount(b.walletBalance),
          })),
        );
        data.warnings.push(
          "Wallet balances only: not net equity, borrowing liabilities or derivatives position value. Earn and subaccounts are excluded. Classic Spot executions may be unavailable.",
        );
        const tickers = await optional(
          data,
          "Public prices",
          async () => bybitResult(await c.getTickers({ category: "spot" })),
          null,
        );
        for (const t of tickers?.list ?? []) {
          const pair = tradePair(t.symbol);
          if (pair)
            data.prices.push({
              ...pair,
              price: amount(t.lastPrice),
              source: "Bybit spot",
            });
        }
        const budget = historyBudget(options, data, 250);
        for (const kind of ["deposit", "withdrawal", "trade"] as const) {
          await optional(
            data,
            `${kind} history`,
            async () => {
              for (const window of windows(
                options,
                kind === "trade" ? 7 : 30,
              )) {
                await cursorPages(
                  options,
                  data,
                  `Bybit ${kind}`,
                  async (cursor) => {
                    await budget();
                    if (kind === "deposit") {
                      const r = bybitResult(
                        await c.getDepositRecords({
                          ...window,
                          limit: 50,
                          cursor,
                        }),
                      );
                      return {
                        rows: r.rows.map((v) =>
                          transaction(this.id, "deposits", {
                            id: v.id ?? v.txID,
                            account: "Spot / Funding",
                            time: iso(Number(v.successAt)),
                            kind,
                            asset: canonical(v.coin),
                            amount: amount(v.amount),
                            fee: amount(v.depositFee || "0"),
                            feeAsset: canonical(v.coin),
                            status: String(v.status),
                          }),
                        ),
                        next: r.nextPageCursor,
                      };
                    }
                    if (kind === "withdrawal") {
                      const r = bybitResult(
                        await c.getWithdrawalRecords({
                          ...window,
                          limit: 50,
                          cursor,
                        }),
                      );
                      return {
                        rows: r.rows.map((v) =>
                          transaction(this.id, "withdrawals", {
                            id: v.withdrawId,
                            account: "Spot / Funding",
                            time: iso(Number(v.createTime)),
                            kind,
                            asset: canonical(v.coin),
                            amount: amount(v.amount),
                            fee: amount(v.withdrawFee || "0"),
                            feeAsset: canonical(v.coin),
                            status: v.status,
                          }),
                        ),
                        next: r.nextPageCursor,
                      };
                    }
                    const r = bybitResult(
                      await c.getExecutionList({
                        ...window,
                        category: "spot",
                        limit: 100,
                        cursor,
                      }),
                    );
                    return {
                      rows: r.list.map((v) => {
                        const pair = tradePair(v.symbol);
                        return transaction(this.id, "executions", {
                          id: v.execId,
                          account: accountType,
                          time: iso(Number(v.execTime)),
                          kind,
                          asset: pair?.base ?? v.symbol,
                          amount: amount(v.execQty),
                          pair: pair ? `${pair.base}/${pair.quote}` : v.symbol,
                          side: v.side.toLowerCase(),
                          price: amount(v.execPrice),
                          cost: amount(v.execValue),
                          fee: amount(v.execFee || "0"),
                          feeAsset: v.feeCurrency
                            ? canonical(v.feeCurrency)
                            : undefined,
                        });
                      }),
                      next: r.nextPageCursor,
                    };
                  },
                  (row) => data.history.push(row),
                );
              }
            },
            undefined,
          );
        }
        finishHistory(data, options);
      },
    );
  }
}
