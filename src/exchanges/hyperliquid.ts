import type { RestClient } from "@siebly/hyperliquid-api";
import type {
  ExchangeAdapter,
  LoadOptions,
  Transaction,
} from "../core/types.js";
import {
  amount,
  iso,
  guarded,
  optional,
  finishHistory,
} from "../core/common.js";
import { balance, fill, funding, historyReader, price } from "./reads.js";

type Client = Pick<
  RestClient,
  | "getSpotBalances"
  | "getUserAbstraction"
  | "getPerpAccountSummary"
  | "getSpotMetadata"
  | "getAllMids"
  | "getUserFillsByTime"
  | "getUserNonFundingLedgerUpdates"
>;
type LedgerUpdate = Awaited<
  ReturnType<Client["getUserNonFundingLedgerUpdates"]>
>[number];

function ledgerRow({
  delta,
  hash,
  time,
}: LedgerUpdate): Omit<Transaction, "exchange">[] {
  const id = [hash, time, delta.type].join(":");
  if (delta.type === "deposit" || delta.type === "withdraw")
    return [
      funding(
        delta.type === "deposit" ? "deposit" : "withdrawal",
        id,
        time,
        "USDC",
        delta.usdc,
        delta.type === "withdraw" ? { fee: delta.fee, feeAsset: "USDC" } : {},
      ),
    ];
  // Liquidation summaries and other entries without a single asset amount are excluded.
  const quantity =
    "usdc" in delta ? delta.usdc : "amount" in delta ? delta.amount : undefined;
  const asset =
    "usdc" in delta ? "USDC" : "token" in delta ? delta.token : undefined;
  if (!asset || quantity === undefined) return [];
  return [
    {
      id: id + ":" + asset + ":" + quantity,
      source: "non-funding ledger",
      kind: delta.type,
      account: "Clearinghouse",
      time: iso(time),
      asset,
      amount: amount(quantity),
      fee: "fee" in delta ? delta.fee : undefined,
      feeAsset: "feeToken" in delta ? delta.feeToken : undefined,
    },
  ];
}

export class HyperliquidAdapter implements ExchangeAdapter {
  readonly id = "hyperliquid" as const;
  constructor(
    private client: Client,
    private address: string,
  ) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(address))
      throw new Error("Invalid public wallet address");
  }
  load(options: LoadOptions) {
    const c = this.client;
    const user = this.address;
    return guarded(
      this.id,
      async () => ({ status: "public-address-only", warnings: [] }),
      async (data) => {
        for (const r of (await c.getSpotBalances({ user })).balances)
          balance(data, "Spot", r.coin, r.total);
        await optional(
          data,
          "Separate clearinghouse equity",
          async () => {
            const mode = await c.getUserAbstraction({ user });
            if (mode === "unifiedAccount" || mode === "portfolioMargin") return;
            if (!["default", "disabled", "dexAbstraction"].includes(mode))
              throw new Error("Unknown account mode");
            const perp = await c.getPerpAccountSummary({ user });
            balance(
              data,
              "Perp equity (default DEX)",
              "USDC",
              perp.marginSummary.accountValue,
            );
          },
          undefined,
        );
        const pairs = new Map<string, string>();
        await optional(
          data,
          "Spot mid prices",
          async () => {
            const meta = await c.getSpotMetadata();
            const tokens = new Map(meta.tokens.map((t) => [t.index, t.name]));
            const mids = await c.getAllMids();
            for (const market of meta.universe) {
              const [base, quote] = market.tokens.map((i) => tokens.get(i));
              if (!base || !quote) continue;
              const symbol = base + "/" + quote;
              const indexName = "@" + market.index;
              pairs.set(indexName, symbol);
              pairs.set(market.name, symbol);
              price(data, symbol, mids[market.name] ?? mids[indexName]);
            }
          },
          undefined,
        );
        data.warnings.push(
          "Fills cover up to the latest 10,000 executions. Ledger history covers deposits, withdrawals and updates with a single identifiable asset amount.",
        );
        const read = historyReader(data, options);
        await read("User fills", async ({ startTime, endTime }, cursor) => {
          const rows = await c.getUserFillsByTime({
            user,
            startTime: Number(cursor ?? startTime),
            endTime,
          });
          return {
            rows: rows.map((r) => {
              const symbol = pairs.get(r.coin);
              return fill(
                symbol ?? r.coin,
                r.tid,
                r.time,
                r.sz,
                {
                  side: r.side === "B" ? "buy" : "sell",
                  price: r.px,
                  fee: r.fee,
                  feeAsset: r.feeToken,
                },
                symbol || r.coin.startsWith("@") || r.coin.includes("/")
                  ? "Spot"
                  : "Perpetual",
              );
            }),
            next:
              rows.length === 2000
                ? String(Math.max(...rows.map((r) => r.time)))
                : undefined,
          };
        });
        await read(
          "Non-funding ledger",
          async ({ startTime, endTime }, cursor) => {
            const rows = await c.getUserNonFundingLedgerUpdates({
              user,
              startTime: Number(cursor ?? startTime),
              endTime,
            });
            return {
              rows: rows.flatMap(ledgerRow),
              next:
                rows.length === 2000
                  ? String(Math.max(...rows.map((r) => r.time)))
                  : undefined,
            };
          },
        );
        finishHistory(data, options);
      },
    );
  }
}
