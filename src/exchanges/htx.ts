import type { SpotClient } from "@siebly/htx-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { guarded, optional, finishHistory } from "../core/common.js";
import { scopePermissions } from "../core/permissions.js";
import { balance, fill, funding, historyReader, price } from "./reads.js";

type Client = Pick<
  SpotClient,
  | "getUserUid"
  | "getSubUserApiKey"
  | "getAccounts"
  | "getAccountBalance"
  | "getTickers"
  | "getMatchResults"
  | "getDepositWithdrawHistory"
>;
function result<T>(r: { status?: string; code?: string | number; data: T }) {
  if (r.code !== undefined ? Number(r.code) !== 200 : r.status !== "ok")
    throw new Error("Request rejected");
  return r.data;
}
export class HtxAdapter implements ExchangeAdapter {
  readonly id = "htx" as const;
  constructor(
    private client: Client,
    private key: string,
  ) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => {
        const uid = result(await c.getUserUid());
        const matches = result(
          await c.getSubUserApiKey({ uid, accessKey: this.key }),
        ).filter((r) => r.accessKey === this.key);
        if (matches.length !== 1) throw new Error("Cannot identify key");
        return scopePermissions(
          matches[0].permission,
          ["readonly"],
          /trade|withdraw|transfer/,
        );
      },
      async (data) => {
        const accounts = result(await c.getAccounts()).filter(
          (r) => r.type === "spot" && r.state === "working",
        );
        let loaded = 0;
        for (const account of accounts)
          await optional(
            data,
            "Spot balance",
            async () => {
              for (const r of result(
                await c.getAccountBalance({ accountId: account.id }),
              ).list)
                balance(data, "Spot / " + r.type, r.currency, r.balance);
              loaded++;
            },
            undefined,
          );
        if (accounts.length && !loaded)
          throw new Error("Spot balances unavailable");
        await optional(
          data,
          "Public prices",
          async () => {
            for (const r of result(await c.getTickers()))
              price(data, r.symbol, r.close);
          },
          undefined,
        );
        const read = historyReader(data, options);
        await read(
          "Spot matches",
          async ({ startTime, endTime }, from) => {
            const rows = result(
              await c.getMatchResults({
                "start-time": startTime,
                "end-time": endTime,
                from,
                direct: "next",
                size: 100,
              }),
            );
            return {
              rows: rows.map((r) =>
                fill(r.symbol, r.id, r["created-at"], r["filled-amount"], {
                  side: r.type.split("-")[0],
                  price: r.price,
                  fee: r["filled-fees"],
                  feeAsset: r["fee-currency"]?.toUpperCase(),
                }),
              ),
              next: rows.length === 100 ? String(rows.at(-1)!.id) : undefined,
            };
          },
          2,
          120,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          await read(kind, async ({ startTime }, from) => {
            const rows = result(
              await c.getDepositWithdrawHistory({
                type: kind === "deposit" ? "deposit" : "withdraw",
                from,
                direct: "next",
                size: "50",
              }),
            );
            const last = rows.at(-1);
            return {
              rows: rows.map((r) =>
                funding(kind, r.id, r["created-at"], r.currency, r.amount, {
                  fee: String(r.fee),
                  feeAsset: r.currency.toUpperCase(),
                  status: r.state,
                }),
              ),
              next:
                rows.length === 50 && last && last["created-at"] >= startTime
                  ? String(last.id)
                  : undefined,
            };
          });
        }
        finishHistory(data, options);
      },
    );
  }
}
