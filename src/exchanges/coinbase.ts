import type { CBAdvancedTradeClient } from "coinbase-api";
import type { ExchangeAdapter, LoadOptions } from "../core/types.js";
import {
  Decimal,
  guarded,
  optional,
  finishHistory,
  cursorPages,
  iso,
  sum,
} from "../core/common.js";
import { balance, fill, historyReader, price } from "./reads.js";

type Client = Pick<
  CBAdvancedTradeClient,
  "getApiKeyPermissions" | "getAccounts" | "getPublicProducts" | "getFills"
>;
export class CoinbaseAdapter implements ExchangeAdapter {
  readonly id = "coinbase" as const;
  constructor(private client: Client) {}
  load(options: LoadOptions) {
    const c = this.client;
    return guarded(
      this.id,
      async () => {
        const p = await c.getApiKeyPermissions();
        if (
          p.can_view === false ||
          p.can_trade === true ||
          p.can_transfer === true
        )
          return {
            status: "blocked",
            warnings: [
              "Coinbase requires View access with Trade and Transfer disabled.",
            ],
          };
        if (
          p.can_view !== true ||
          p.can_trade !== false ||
          p.can_transfer !== false
        )
          throw new Error("Incomplete permission data");
        return { status: "verified", warnings: [] };
      },
      async (data) => {
        await cursorPages(
          options,
          data,
          "Accounts",
          async (cursor) => {
            const page = await c.getAccounts({ cursor, limit: 250 });
            if (page.has_next && !page.cursor)
              data.warnings.push(
                "Account cursor missing. Balances may be incomplete.",
              );
            return {
              rows: page.accounts,
              next: page.has_next ? page.cursor : undefined,
            };
          },
          (r) =>
            balance(
              data,
              "Spot",
              r.currency,
              sum(r.available_balance.value, r.hold.value),
            ),
        );
        await optional(
          data,
          "Public prices",
          async () => {
            const { products } = await c.getPublicProducts({
              product_type: "SPOT",
              get_all_products: true,
            });
            for (const r of products)
              price(
                data,
                r.base_currency_id + "/" + r.quote_currency_id,
                r.price,
              );
          },
          undefined,
        );
        data.warnings.push(
          "Coinbase Advanced Trade does not expose deposit or withdrawal history.",
        );
        await historyReader(data, options)(
          "Fills",
          async ({ startTime, endTime }, cursor) => {
            const page = await c.getFills({
              start_sequence_timestamp: iso(startTime),
              end_sequence_timestamp: iso(endTime),
              cursor,
              limit: 100,
            });
            return {
              rows: page.fills.map((r) => {
                const size = r.size_in_quote
                  ? new Decimal(r.size).div(r.price).toFixed()
                  : r.size;
                return fill(
                  r.product_id,
                  r.entry_id,
                  Date.parse(r.trade_time),
                  size,
                  {
                    side: r.side.toLowerCase(),
                    price: r.price,
                    fee: r.commission,
                    cost: r.size_in_quote ? r.size : undefined,
                  },
                  "Advanced Trade",
                );
              }),
              next: page.cursor,
            };
          },
        );
        finishHistory(data, options);
      },
    );
  }
}
