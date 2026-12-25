import { describe, expect, it, vi } from "vitest";
import { aggregate, loadPortfolio, priceMap } from "../src/core/portfolio.js";
import { cursorPages, empty, historyBudget, sum } from "../src/core/common.js";
import { boundedInteger } from "../src/config.js";
import { cachedLoader } from "../src/http.js";
import { examplePortfolio } from "../src/demo.js";
import { options } from "./fixtures.js";
describe("pricing and portfolio", () => {
  it("uses decimal-safe totals, BTC bridges and approximate stablecoins; keeps unpriced assets", () => {
    const e = empty("binance");
    e.balances = [
      { exchange: "binance", account: "Spot", asset: "BTC", amount: "0.1" },
      { exchange: "binance", account: "Funding", asset: "BTC", amount: "0.2" },
      { exchange: "binance", account: "Spot", asset: "ALT", amount: "2" },
      { exchange: "binance", account: "Spot", asset: "USDC", amount: "0.1" },
      { exchange: "binance", account: "Spot", asset: "UNKNOWN", amount: "12" },
    ];
    e.prices = [
      { base: "BTC", quote: "USDT", price: "80000", source: "fixture" },
      { base: "ALT", quote: "BTC", price: "0.001", source: "fixture" },
    ];
    const p = aggregate([e], options);
    expect(p.totalUsd).toBe("24160.1");
    expect(p.exchangeTotals.binance).toBe("24160.1");
    expect(p.holdings.find((h) => h.asset === "BTC")).toMatchObject({
      amount: "0.3",
      valueUsd: "24000",
      priceUsd: "80000",
    });
    expect(p.holdings.find((h) => h.asset === "ALT")).toMatchObject({
      priceUsd: "80",
      valueUsd: "160",
    });
    expect(p.holdings.find((h) => h.asset === "UNKNOWN")).toMatchObject({
      valueUsd: null,
      allocation: "0",
    });
    expect(Number(sum(...p.holdings.map((h) => h.allocation)))).toBeCloseTo(
      100,
      3,
    );
    expect(p.holdings.find((h) => h.asset === "BTC")!.priceSource).toContain(
      "fallback",
    );
  });
  it("prefers actual stablecoin/USD prices to the fallback and supports inverse EUR pairs", () => {
    const prices = priceMap([
      { base: "USDT", quote: "USD", price: "0.95", source: "fixture" },
      { base: "BTC", quote: "USDT", price: "100", source: "fixture" },
      { base: "USD", quote: "EUR", price: "0.8", source: "fixture" },
    ]);
    expect(prices.get("BTC")!.value.toFixed()).toBe("95");
    expect(prices.get("EUR")!.value.toFixed()).toBe("1.25");
    expect(prices.get("USDT")!.source).not.toContain("fallback");
  });
  it("ignores zero, negative and non-finite prices and handles empty portfolios", () => {
    const prices = priceMap(
      ["0", "-1", "NaN", "Infinity", "bad"].map((price, i) => ({
        base: `TEST${i}`,
        quote: "USD",
        price,
        source: "fixture",
      })),
    );
    expect([...prices.keys()].some((k) => k.startsWith("TEST"))).toBe(false);
    expect(aggregate([], options).totalUsd).toBe("0");
  });
  it("preserves working exchanges when another throws and removes raw errors entirely", async () => {
    const good = empty("bybit");
    good.balances = [
      { exchange: "bybit", account: "Spot", asset: "USD", amount: "12.3" },
    ];
    const p = await loadPortfolio(
      [
        {
          id: "binance",
          load: async () => {
            throw new Error(
              "https://api.binance.com/a?signature=fixture-signature&api_key=fixture-key fixture-secret",
            );
          },
        },
        { id: "bybit", load: async () => good },
        { id: "kraken", load: async () => empty("kraken") },
      ],
      options,
    );
    expect(p.exchanges).toHaveLength(3);
    expect(p.totalUsd).toBe("12.3");
    expect(p.exchanges[0].status).toBe("error");
    expect(JSON.stringify(p)).not.toMatch(
      /fixture-signature|fixture-key|fixture-secret|signature=|api.binance.com/,
    );
    expect(p.exchanges[1].status).toBe("ok");
  });
  it("keeps negative balances instead of silently turning liabilities positive", () => {
    const e = empty("kraken");
    e.balances = [
      { exchange: "kraken", account: "Spot", asset: "USD", amount: "-5" },
    ];
    const p = aggregate([e], options);
    expect(p.totalUsd).toBe("-5");
    expect(p.holdings[0].allocation).toBe("0");
  });
});
describe("bounded work and caching", () => {
  it("stops at a page cap and reports incomplete history", async () => {
    let cursor = 0;
    const data = empty("kraken");
    const fetch = vi.fn(async () => ({ rows: [1], next: String(++cursor) }));
    const consume = vi.fn();
    await cursorPages(options, data, "Ledger", fetch, consume);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(data.warnings[0]).toContain("page limit");
  });
  it("enforces a shared history request budget", async () => {
    const data = empty("binance");
    const request = historyBudget(options, data, 0);
    for (let i = 0; i < 200; i++) await request();
    await expect(request()).rejects.toThrow();
    expect(data.warnings.join(" ")).toContain("budget reached");
  });
  it("coalesces concurrent snapshot reads and caches the completed snapshot", async () => {
    const source = vi.fn(async () => examplePortfolio());
    const load = cachedLoader(source);
    const [a, b] = await Promise.all([load(), load()]);
    expect(a).toBe(b);
    await load();
    expect(source).toHaveBeenCalledTimes(1);
  });
  it("retries the next read after a failed snapshot", async () => {
    const source = vi
      .fn<() => Promise<ReturnType<typeof examplePortfolio>>>()
      .mockRejectedValueOnce(new Error("fixture"))
      .mockResolvedValue(examplePortfolio());
    const load = cachedLoader(source);
    await expect(load()).rejects.toThrow();
    expect((await load()).example).toBe(true);
  });
  it("validates explicit configuration bounds", () => {
    expect(boundedInteger(undefined, 90, 1, 365)).toBe(90);
    for (const value of ["0", "366", "NaN", "1.1"])
      expect(() => boundedInteger(value, 90, 1, 365)).toThrow();
  });
});
