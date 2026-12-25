import type { RestClient } from "gateio-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import { guarded, optional, finishHistory, sum } from "../core/common.js";
import { balance, fill, funding, historyReader, price } from "./reads.js";

type Client = Pick<
  RestClient,
  | "getAccountMainKeys"
  | "getSpotAccounts"
  | "getSpotTicker"
  | "getSpotTradingHistory"
  | "getDepositRecords"
  | "getWithdrawalRecords"
>;
export class GateAdapter implements ExchangeAdapter {
  readonly id = "gate" as const;
  constructor(
    private client: Client,
    private key: string,
  ) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => {
        const matches = (await c.getAccountMainKeys()).filter(
          (r) => r.key === this.key,
        );
        if (matches.length !== 1 || !matches[0].perms?.length)
          throw new Error("Cannot identify key");
        const scopes = matches[0].perms;
        if (scopes.some((p) => p.read_only === false))
          return { status: "blocked", warnings: [] };
        if (!scopes.every((p) => p.read_only === true))
          throw new Error("Incomplete permissions");
        return { status: "verified", warnings: [] };
      },
      async (data) => {
        for (const r of await c.getSpotAccounts())
          balance(data, "Spot", r.currency, sum(r.available, r.locked));
        await optional(
          data,
          "Public prices",
          async () => {
            for (const r of await c.getSpotTicker())
              price(data, r.currency_pair, r.last);
          },
          undefined,
        );
        const read = historyReader(data, options);
        await read(
          "Spot trades",
          async ({ startTime, endTime }, cursor) => {
            const page = Number(cursor ?? 1);
            const rows = await c.getSpotTradingHistory({
              account: "spot",
              from: Math.floor(startTime / 1000),
              to: Math.floor(endTime / 1000),
              limit: 100,
              page,
            });
            return {
              rows: rows.map((r) =>
                fill(
                  r.currency_pair,
                  r.currency_pair + ":" + r.id,
                  Number(r.create_time_ms),
                  r.amount,
                  {
                    side: r.side,
                    price: r.price,
                    fee: r.fee,
                    feeAsset: r.fee_currency,
                  },
                ),
              ),
              next: rows.length === 100 ? String(page + 1) : undefined,
            };
          },
          7,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          await read(
            kind,
            async ({ startTime, endTime }, cursor) => {
              const offset = Number(cursor ?? 0);
              const params = {
                from: Math.floor(startTime / 1000),
                to: Math.floor(endTime / 1000),
                limit: 100,
                offset,
              };
              const rows =
                kind === "deposit"
                  ? await c.getDepositRecords(params)
                  : await c.getWithdrawalRecords(params);
              return {
                rows: rows.map((r) =>
                  funding(
                    kind,
                    r.id,
                    Number(r.timestamp) * 1000,
                    r.currency,
                    r.amount,
                    { status: r.status },
                  ),
                ),
                next: rows.length === 100 ? String(offset + 100) : undefined,
              };
            },
            30,
          );
        }
        finishHistory(data, options);
      },
    );
  }
}
