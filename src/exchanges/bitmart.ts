import type { RestClient } from "bitmart-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { guarded, optional, finishHistory, sum } from "../core/common.js";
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
  RestClient,
  | "getAccountInfoV1"
  | "getSpotWalletBalanceV1"
  | "getSpotTickersV3"
  | "getSpotAccountTradesV4"
  | "getDepositWithdrawHistoryV2"
>;
const result = <T>(r: { code: number; data: T }) => responseData(r, 1000);
export class BitmartAdapter implements ExchangeAdapter {
  readonly id = "bitmart" as const;
  constructor(private client: Client) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => {
        const info = await c.getAccountInfoV1();
        if (info.success !== true) throw new Error("Permission lookup failed");
        const current = info.data.api_keys.filter((r) => r.is_current === true);
        if (current.length !== 1) throw new Error("Cannot identify key");
        return scopePermissions(
          current[0].permissions,
          ["read-only", "read_only", "readonly", "read"],
          /trade|trading|withdraw|transfer|spot|margin|contract|futures|finance|earn/,
        );
      },
      async (data) => {
        for (const r of result(await c.getSpotWalletBalanceV1()).wallet)
          balance(data, "Spot", r.id, sum(r.available, r.frozen));
        await optional(
          data,
          "Public prices",
          async () => {
            for (const [symbol, last] of result(await c.getSpotTickersV3()))
              price(data, symbol, last);
          },
          undefined,
        );
        const read = historyReader(data, options);
        await read(
          "Spot fills",
          async ({ startTime, endTime }, cursor) => {
            const rows = result(
              await c.getSpotAccountTradesV4({
                orderMode: "spot",
                startTime,
                endTime: Number(cursor ?? endTime),
                limit: 100,
              }),
            );
            return {
              rows: rows.map((r) =>
                fill(r.symbol, r.tradeId, r.createTime, r.size, {
                  side: r.side,
                  price: r.price,
                  cost: r.notional,
                  fee: r.fee,
                  feeAsset: r.feeCoinName,
                }),
              ),
              next:
                rows.length === 100
                  ? String(Math.min(...rows.map((r) => r.createTime)))
                  : undefined,
            };
          },
          7,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          const operation = kind === "deposit" ? "deposit" : "withdraw";
          await read(
            kind,
            async ({ startTime, endTime }, cursor) => {
              // The SDK forwards params unchanged. The V2 HTTP endpoint documents camel-case times.
              const params = {
                operation_type: operation,
                startTime,
                endTime: Number(cursor ?? endTime),
                N: 100,
              } as const;
              const rows = result(
                await c.getDepositWithdrawHistoryV2(params),
              ).records;
              return {
                rows: rows.map((r) =>
                  funding(
                    kind,
                    kind === "deposit" ? r.deposit_id : r.withdraw_id,
                    r.apply_time,
                    r.currency,
                    r.arrival_amount,
                    {
                      fee: r.fee,
                      feeAsset: r.currency,
                      status: String(r.status),
                    },
                  ),
                ),
                next:
                  rows.length === 100
                    ? String(Math.min(...rows.map((r) => r.apply_time)))
                    : undefined,
              };
            },
            30,
            90,
          );
        }
        finishHistory(data, options);
      },
    );
  }
}
