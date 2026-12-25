import type { SpotClient } from "@siebly/kraken-api";
import type {
  ExchangeAdapter,
  LoadOptions,
  Transaction,
} from "../core/types.js";
import {
  amount,
  canonical,
  cursorPages,
  DAY,
  finishHistory,
  guarded,
  historyBudget,
  iso,
  optional,
  transaction,
} from "../core/common.js";
import { krakenPermissions } from "../core/permissions.js";
export type KrakenClient = Pick<
  SpotClient,
  | "getApiKeyInfo"
  | "getAccountBalance"
  | "getAssetInfo"
  | "getAssetPairs"
  | "getTicker"
  | "getLedgersInfo"
  | "getTradesHistory"
  | "getDepositsStatus"
  | "getWithdrawalsStatus"
>;
export function krakenResult<T>(response: { error: string[]; result: T }): T {
  if (!Array.isArray(response.error) || response.error.length)
    throw new Error("Kraken request rejected");
  return response.result;
}
type FundingRow = {
  refid: string;
  time: number;
  asset: string;
  amount: string;
  fee: string;
  status: string;
};
// The SDK types withdrawals as an array; cursor-enabled responses can be keyed objects.
function fundingPage(raw: unknown): { rows: FundingRow[]; next?: string } {
  if (!raw || typeof raw !== "object")
    throw new Error("Invalid funding response");
  const object = raw as Record<string, unknown>;
  const values: unknown[] = Array.isArray(raw)
    ? raw
    : Object.values(object).flatMap((v) => (Array.isArray(v) ? v : []));
  const rows = values.map((v) => {
    if (!v || typeof v !== "object") throw new Error("Invalid funding row");
    const r = v as Record<string, unknown>;
    if (
      typeof r.refid !== "string" ||
      typeof r.time !== "number" ||
      typeof r.asset !== "string" ||
      typeof r.amount !== "string" ||
      typeof r.fee !== "string" ||
      typeof r.status !== "string"
    )
      throw new Error("Invalid funding row");
    return {
      refid: r.refid,
      time: r.time,
      asset: r.asset,
      amount: r.amount,
      fee: r.fee,
      status: r.status,
    };
  });
  return {
    rows,
    next: typeof object.cursor === "string" ? object.cursor : undefined,
  };
}
export class KrakenAdapter implements ExchangeAdapter {
  readonly id = "kraken" as const;
  constructor(private client: KrakenClient) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => krakenPermissions(krakenResult(await c.getApiKeyInfo())),
      async (data) => {
        const assets = await optional(
          data,
          "Public asset metadata",
          async () => krakenResult(await c.getAssetInfo()),
          {},
        );
        const normalise = (asset: string) => {
          const base = asset.split(".")[0];
          const fallback: Record<string, string> = {
            XXBT: "BTC",
            XETH: "ETH",
            XXDG: "DOGE",
            ZUSD: "USD",
            ZEUR: "EUR",
            ZGBP: "GBP",
          };
          return canonical(assets[base]?.altname ?? fallback[base] ?? base);
        };
        const account = (asset: string) =>
          asset.includes(".")
            ? `Spot / ${asset.slice(asset.indexOf(".") + 1)}`
            : "Spot";
        const balances = krakenResult(await c.getAccountBalance());
        data.balances = Object.entries(balances).map(([asset, value]) => ({
          exchange: this.id,
          account: account(asset),
          asset: normalise(asset),
          amount: amount(value),
        }));
        data.warnings.push(
          "Spot balances include returned .S/.F/.M suffix accounts, grouped by the underlying asset. Separate earn products, futures and other wallets are excluded. Ledger history requires Query Ledger Entries. Trades and ledger rows can describe the same event; do not sum them as cash flow.",
        );
        const pairs = await optional(
          data,
          "Public pair metadata",
          async () => krakenResult(await c.getAssetPairs()),
          {},
        );
        const tickers = await optional(
          data,
          "Public prices",
          async () => krakenResult(await c.getTicker()),
          {},
        );
        const pairNames = new Map<string, { base: string; quote: string }>();
        for (const [id, p] of Object.entries(pairs)) {
          const pair = { base: normalise(p.base), quote: normalise(p.quote) };
          pairNames.set(id, pair);
          pairNames.set(p.altname, pair);
          const price = tickers[id]?.c[0] ?? tickers[p.altname]?.c[0];
          if (price)
            data.prices.push({
              ...pair,
              price: amount(price),
              source: "Kraken spot",
            });
        }
        const range = {
          start: Math.floor((options.now - options.historyDays * DAY) / 1000),
          end: Math.floor(options.now / 1000),
        };
        const budget = historyBudget(options, data, 1100);
        await optional(
          data,
          "Ledger history (Query Ledger Entries required)",
          async () => {
            await cursorPages(
              options,
              data,
              "Kraken ledger",
              async (cursor) => {
                await budget();
                const r = krakenResult(
                  await c.getLedgersInfo({
                    ...range,
                    with_cursor: true,
                    cursor,
                  }),
                );
                return { rows: Object.entries(r.ledger), next: r.cursor?.next };
              },
              ([id, r]) =>
                data.history.push(
                  transaction(this.id, "ledger", {
                    id,
                    account: account(r.asset),
                    time: iso(r.time * 1000),
                    kind: r.type,
                    asset: normalise(r.asset),
                    amount: amount(r.amount),
                    fee: amount(r.fee),
                    feeAsset: normalise(r.asset),
                  }),
                ),
            );
          },
          undefined,
        );
        await optional(
          data,
          "Trade history",
          async () => {
            await cursorPages(
              options,
              data,
              "Kraken trades",
              async (cursor) => {
                await budget();
                const r = krakenResult(
                  await c.getTradesHistory({
                    ...range,
                    with_cursor: true,
                    cursor,
                  }),
                );
                return { rows: Object.entries(r.trades), next: r.cursor?.next };
              },
              ([id, r]) => {
                const pair = pairNames.get(r.pair);
                data.history.push(
                  transaction(this.id, "trades", {
                    id,
                    account: "Spot",
                    time: iso(r.time * 1000),
                    kind: "trade",
                    asset: pair?.base ?? r.pair,
                    amount: amount(r.vol),
                    pair: pair ? `${pair.base}/${pair.quote}` : r.pair,
                    side: r.type,
                    price: amount(r.price),
                    cost: amount(r.cost),
                    fee: amount(r.fee),
                    feeAsset: pair?.quote,
                  }),
                );
              },
            );
          },
          undefined,
        );
        for (const kind of ["deposit", "withdrawal"] as const) {
          const statusRows: Transaction[] = [];
          try {
            await cursorPages(
              options,
              data,
              `Kraken ${kind} status`,
              async (cursor) => {
                await budget();
                const params = {
                  start: String(range.start),
                  end: String(range.end),
                  cursor: cursor ?? true,
                  limit: 50,
                };
                const raw =
                  kind === "deposit"
                    ? krakenResult(await c.getDepositsStatus(params))
                    : krakenResult(await c.getWithdrawalsStatus(params));
                return fundingPage(raw);
              },
              (r) =>
                statusRows.push(
                  transaction(this.id, `${kind}-status`, {
                    id: r.refid,
                    account: account(r.asset),
                    time: iso(r.time * 1000),
                    kind,
                    asset: normalise(r.asset),
                    amount: amount(r.amount),
                    fee: amount(r.fee),
                    feeAsset: normalise(r.asset),
                    status: r.status,
                  }),
                ),
            );
          } catch {
            data.warnings.push(
              `Kraken ${kind} status unavailable; using ${kind} ledger entries where available, or any status pages already returned. Do not enable write permissions to access status endpoints.`,
            );
          }
          // Ledger is canonical; otherwise retain even partially fetched status pages.
          if (
            !data.history.some((t) => t.source === "ledger" && t.kind === kind)
          )
            data.history.push(...statusRows);
        }
        finishHistory(data, options);
      },
    );
  }
}
