import type { RestClient } from "okx-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { guarded, optional, finishHistory } from "../core/common.js";
import { scopePermissions } from "../core/permissions.js";
import { balance, fill, funding, historyReader, price } from "./reads.js";

type Client = Pick<
  RestClient,
  | "getAccountConfiguration"
  | "getBalance"
  | "getBalances"
  | "getTickers"
  | "getFillsHistory"
  | "getDepositHistory"
  | "getWithdrawalHistory"
>;

// The SDK leaves withdrawal rows untyped. Copy only validated portfolio fields.
function withdrawal(value: unknown) {
  if (!value || typeof value !== "object")
    throw new Error("Invalid withdrawal");
  const r = value as Record<string, unknown>;
  if (
    typeof r.wdId !== "string" ||
    typeof r.ts !== "string" ||
    typeof r.ccy !== "string" ||
    typeof r.amt !== "string" ||
    typeof r.state !== "string"
  )
    throw new Error("Invalid withdrawal");
  return funding("withdrawal", r.wdId, Number(r.ts), r.ccy, r.amt, {
    status: r.state,
    fee: typeof r.fee === "string" ? r.fee : undefined,
    feeAsset: typeof r.feeCcy === "string" ? r.feeCcy : r.ccy,
  });
}

export class OkxAdapter implements ExchangeAdapter {
  readonly id = "okx" as const;
  constructor(private client: Client) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () =>
        scopePermissions(
          (await c.getAccountConfiguration())[0]?.perm,
          ["read_only", "read"],
          /trade|withdraw|transfer/,
        ),
      async (data) => {
        for (const account of await c.getBalance())
          for (const row of account.details)
            balance(data, "Trading", row.ccy, row.cashBal || "0");
        await optional(
          data,
          "Funding balance",
          async () => {
            for (const row of await c.getBalances())
              balance(data, "Funding", row.ccy, row.bal);
          },
          undefined,
        );
        await optional(
          data,
          "Public prices",
          async () => {
            for (const row of await c.getTickers({ instType: "SPOT" }))
              price(data, row.instId, row.last);
          },
          undefined,
        );
        const read = historyReader(data, options);
        await read(
          "Spot fills",
          async ({ startTime, endTime }, after) => {
            const rows = await c.getFillsHistory({
              instType: "SPOT",
              begin: String(startTime),
              end: String(endTime),
              after,
              limit: "100",
            });
            return {
              rows: rows.map((r) =>
                fill(r.instId, r.billId, Number(r.ts), r.fillSz, {
                  side: r.side,
                  price: r.fillPx,
                  fee: r.fee,
                  feeAsset: r.feeCcy,
                }),
              ),
              next: rows.length === 100 ? rows.at(-1)?.billId : undefined,
            };
          },
          undefined,
          90,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          await read(kind, async ({ startTime, endTime }, cursor) => {
            const params = {
              before: String(startTime - 1),
              after: cursor ?? String(endTime + 1),
              limit: "100",
            };
            const rows =
              kind === "deposit"
                ? (await c.getDepositHistory(params)).map((r) =>
                    funding(kind, r.depId, Number(r.ts), r.ccy, r.amt, {
                      status: r.state,
                    }),
                  )
                : (await c.getWithdrawalHistory(params)).map(withdrawal);
            const oldest = Math.min(...rows.map((r) => Date.parse(r.time)));
            return {
              rows,
              next:
                rows.length === 100 && oldest > startTime
                  ? String(oldest)
                  : undefined,
            };
          });
        }
        finishHistory(data, options);
      },
    );
  }
}
