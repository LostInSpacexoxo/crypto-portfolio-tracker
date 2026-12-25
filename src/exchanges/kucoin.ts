import type { SpotClient } from "kucoin-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { guarded, optional, finishHistory } from "../core/common.js";
import { scopePermissions } from "../core/permissions.js";
import {
  balance,
  fill,
  funding,
  historyReader,
  price,
  responseData,
} from "./reads.js";

type Client = Pick<
  SpotClient,
  | "getApikeyInfo"
  | "getBalances"
  | "getTickers"
  | "getHFFilledOrders"
  | "getDeposits"
  | "getWithdrawals"
>;
const result = <T>(r: { code: string; data: T }) => responseData(r, "200000");
export class KucoinAdapter implements ExchangeAdapter {
  readonly id = "kucoin" as const;
  constructor(private client: Client) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () =>
        scopePermissions(
          result(await c.getApikeyInfo()).permission,
          ["general"],
          /trad(e|ing)|spot|margin|futures|withdraw|transfer|earn|flexible|lead|unified/,
        ),
      async (data) => {
        for (const r of result(await c.getBalances())) {
          if (r.type === "main" || r.type === "trade")
            balance(
              data,
              r.type === "main" ? "Funding" : "Spot",
              r.currency,
              r.balance,
            );
        }
        const tickers = await optional(
          data,
          "Public prices",
          async () => result(await c.getTickers()).ticker,
          [],
        );
        for (const r of tickers) price(data, r.symbol, r.last);
        const read = historyReader(data, options);
        for (const kind of ["deposit", "withdrawal"] as const) {
          await read(
            kind,
            async ({ startTime, endTime }, cursor) => {
              const params = {
                startAt: startTime,
                endAt: endTime,
                currentPage: Number(cursor ?? 1),
                pageSize: 50,
              };
              const page =
                kind === "deposit"
                  ? result(await c.getDeposits(params))
                  : result(await c.getWithdrawals(params));
              return {
                rows: page.items.map((r) => {
                  if (
                    !(r.id || r.walletTxId) ||
                    !r.currency ||
                    r.amount == null ||
                    r.createdAt == null
                  )
                    throw new Error("Incomplete funding record");
                  return funding(
                    kind,
                    (r.id || r.walletTxId)!,
                    r.createdAt,
                    r.currency,
                    r.amount,
                    { fee: r.fee, feeAsset: r.currency, status: r.status },
                  );
                }),
                next:
                  page.currentPage < page.totalPage
                    ? String(page.currentPage + 1)
                    : undefined,
              };
            },
            7,
          );
        }
        const assets = new Set(
          [
            ...data.balances.filter((b) => b.amount !== "0"),
            ...data.history,
          ].map((r) => r.asset),
        );
        const symbols = tickers
          .filter((r) => assets.has(r.symbol.split("-")[0]))
          .slice(0, options.maxSymbols);
        data.warnings.push(
          "Fills cover up to seven days on detected held or seen pairs only. Sold assets and other pairs can be missing.",
        );
        for (const { symbol } of symbols) {
          await read(
            "Spot fills",
            async ({ startTime, endTime }, cursor) => {
              const page = result(
                await c.getHFFilledOrders({
                  symbol,
                  startAt: startTime,
                  endAt: endTime,
                  lastId: cursor ? Number(cursor) : undefined,
                  limit: 100,
                }),
              );
              return {
                rows: page.items.map((r) =>
                  fill(
                    r.symbol,
                    r.symbol + ":" + r.tradeId,
                    r.createdAt,
                    r.size,
                    {
                      side: r.side,
                      price: r.price,
                      cost: r.funds,
                      fee: r.fee,
                      feeAsset: r.feeCurrency,
                    },
                  ),
                ),
                next:
                  page.items.length === 100 && page.lastId
                    ? String(page.lastId)
                    : undefined,
              };
            },
            undefined,
            7,
          );
        }
        finishHistory(data, options);
      },
    );
  }
}
