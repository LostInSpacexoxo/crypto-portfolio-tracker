import type { RestClientV3 } from "bitget-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { finishHistory, guarded, optional } from "../core/common.js";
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
  RestClientV3,
  | "getAccountInfo"
  | "getBalances"
  | "getFundingAssets"
  | "getTickers"
  | "getTradeFills"
  | "getDepositRecords"
  | "getWithdrawRecords"
>;
const result = <T>(r: { code: string; data: T }) => responseData(r, "00000");
export class BitgetAdapter implements ExchangeAdapter {
  readonly id = "bitget" as const;
  constructor(private client: Client) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => {
        const info = result(await c.getAccountInfo());
        if (typeof info.permType === "string" && /write/i.test(info.permType))
          return { status: "blocked", warnings: [] };
        const grants =
          Array.isArray(info.permissions) && info.permissions.length === 0
            ? { status: "verified" as const, warnings: [] }
            : scopePermissions(
                info.permissions,
                ["uta_mgt"],
                /write|trad(e|ing)|withdraw|transfer|copy_/,
              );
        if (grants.status === "blocked") return grants;
        return scopePermissions(
          info.permType,
          ["read-only", "read_only", "readonly"],
          /write/,
        );
      },
      async (data) => {
        for (const r of result(await c.getBalances()).assets)
          balance(data, "Unified", r.coin, r.balance);
        await optional(
          data,
          "Funding balance",
          async () => {
            for (const r of result(await c.getFundingAssets()))
              balance(data, "Funding", r.coin, r.balance);
          },
          undefined,
        );
        await optional(
          data,
          "Public prices",
          async () => {
            for (const r of result(await c.getTickers({ category: "SPOT" })))
              price(data, r.symbol, r.lastPrice);
          },
          undefined,
        );
        const read = historyReader(data, options);
        await read(
          "Spot fills",
          async ({ startTime, endTime }, cursor) => {
            const page = result(
              await c.getTradeFills({
                category: "SPOT",
                startTime: String(startTime),
                endTime: String(endTime),
                cursor,
                limit: "100",
              }),
            );
            return {
              rows: page.list.map((r) =>
                fill(r.symbol, r.execId, Number(r.createdTime), r.execQty, {
                  side: r.side,
                  price: r.execPrice,
                  cost: r.execValue,
                  fee: r.feeDetail[0]?.fee,
                  feeAsset: r.feeDetail[0]?.feeCoin,
                }),
              ),
              next: page.cursor,
            };
          },
          7,
          90,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          await read(
            kind,
            async ({ startTime, endTime }, cursor) => {
              const params = {
                startTime: String(startTime),
                endTime: String(endTime),
                cursor,
                limit: "100",
              };
              const rows =
                kind === "deposit"
                  ? result(await c.getDepositRecords(params))
                  : result(await c.getWithdrawRecords(params));
              return {
                rows: rows.map((r) =>
                  funding(
                    kind,
                    r.recordId,
                    Number(r.createdTime),
                    r.coin,
                    r.size,
                    {
                      status: r.status,
                      fee: "fee" in r ? r.fee : undefined,
                      feeAsset: "fee" in r ? r.coin.toUpperCase() : undefined,
                    },
                  ),
                ),
                next:
                  rows.length === 100
                    ? rows.reduce(
                        (min, r) =>
                          BigInt(r.orderId) < BigInt(min) ? r.orderId : min,
                        rows[0].orderId,
                      )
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
