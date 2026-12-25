import { aggregate } from "./core/portfolio.js";
import { empty } from "./core/common.js";
import type { ExchangeData, ExchangeId } from "./core/types.js";
// Entirely invented fixtures. No client imports or remote resources.
export function examplePortfolio() {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const make = (
    id: ExchangeId,
    rows: [string, string, string][],
  ): ExchangeData => ({
    ...empty(id),
    permission: {
      status: id === "hyperliquid" ? "public-address-only" : "verified",
      warnings: ["Example permissions. No account is connected."],
    },
    balances: rows.map(([asset, amount, account]) => ({
      exchange: id,
      asset,
      amount,
      account,
    })),
    warnings: ["Example data. Values, balances and transactions are invented."],
  });
  const exchanges = [
    make("binance", [
      ["BTC", "0.12", "Spot"],
      ["ETH", "1.8", "Spot"],
      ["USDT", "850", "Funding"],
    ]),
    make("bybit", [
      ["ETH", "0.7", "UNIFIED"],
      ["SOL", "18", "UNIFIED"],
      ["USDC", "420", "Funding"],
    ]),
    make("kraken", [
      ["BTC", "0.08", "Spot"],
      ["EUR", "600", "Spot"],
      ["DOGE", "1500", "Spot"],
      ["DEMOCOIN", "25", "Spot / S"],
    ]),
    make("okx", [["USDC", "125", "Funding"]]),
    make("bitget", [["BTC", "0.013", "Unified"]]),
    make("kucoin", [["ETH", "0.2", "Spot"]]),
    make("coinbase", [["USD", "350", "Spot"]]),
    make("gate", [["SOL", "3", "Spot"]]),
    make("bitmart", [["USDT", "75", "Spot"]]),
    make("htx", [["ETH", "0.07", "Spot"]]),
    make("hyperliquid", [["USDC", "88", "Spot"]]),
  ];
  exchanges[0].prices = [
    {
      base: "BTC",
      quote: "USD",
      price: "80000",
      source: "Invented example price",
    },
    {
      base: "ETH",
      quote: "USD",
      price: "3000",
      source: "Invented example price",
    },
    {
      base: "SOL",
      quote: "USD",
      price: "150",
      source: "Invented example price",
    },
    {
      base: "DOGE",
      quote: "USD",
      price: "0.15",
      source: "Invented example price",
    },
    {
      base: "EUR",
      quote: "USD",
      price: "1.1",
      source: "Invented example price",
    },
  ];
  for (let i = 0; i < 36; i++) {
    const e = exchanges[i % exchanges.length];
    e.history.push({
      id: `example-${i}`,
      exchange: e.id,
      account: "Spot",
      time: new Date(now - i * 86400000).toISOString(),
      kind:
        e.id === "coinbase"
          ? "trade"
          : i % 3 === 0
            ? "deposit"
            : i % 3 === 1
              ? "trade"
              : "withdrawal",
      asset: i % 2 ? "ETH" : "BTC",
      amount: i % 2 ? "0.1" : "0.005",
      side: i % 3 === 1 ? "buy" : undefined,
      source: "example",
      status: "Example",
    });
  }
  return aggregate(
    exchanges,
    { now, historyDays: 90, maxPages: 5, maxSymbols: 20 },
    true,
  );
}
