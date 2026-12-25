import { Decimal, empty, iso, safeError } from "./common.js";
import type {
  ExchangeAdapter,
  ExchangeData,
  Holding,
  LoadOptions,
  Portfolio,
  PricePair,
} from "./types.js";
interface Price {
  value: Decimal;
  source: string;
}
export function priceMap(pairs: PricePair[]): Map<string, Price> {
  const prices = new Map<string, Price>([
    ["USD", { value: new Decimal(1), source: "USD" }],
  ]);
  const valid = pairs.filter((p) => {
    try {
      const n = new Decimal(p.price);
      return n.isFinite() && n.gt(0) && p.base !== p.quote;
    } catch {
      return false;
    }
  });
  const propagate = () => {
    const known = new Map(prices);
    for (const p of valid) {
      const quote = known.get(p.quote),
        base = known.get(p.base);
      if (!prices.has(p.base) && quote)
        prices.set(p.base, {
          value: new Decimal(p.price).mul(quote.value),
          source: `${p.source}: ${p.base}/${p.quote}; ${quote.source}`,
        });
      if (!prices.has(p.quote) && base)
        prices.set(p.quote, {
          value: base.value.div(p.price),
          source: `${p.source}: ${p.base}/${p.quote}; ${base.source}`,
        });
    }
  };
  // Prefer observed USD paths before introducing approximate stablecoin anchors.
  for (let i = 0; i < 3; i++) propagate();
  for (const asset of ["USDT", "USDC", "FDUSD", "DAI"])
    if (!prices.has(asset))
      prices.set(asset, {
        value: new Decimal(1),
        source: `${asset} ≈ 1 USD fallback`,
      });
  for (let i = 0; i < 3; i++) propagate();
  return prices;
}
export function aggregate(
  exchanges: ExchangeData[],
  options: LoadOptions,
  example = false,
): Portfolio {
  const prices = priceMap(exchanges.flatMap((e) => e.prices));
  const balances = exchanges
    .flatMap((e) => e.balances)
    .map((b) => ({
      ...b,
      valueUsd: prices.has(b.asset)
        ? new Decimal(b.amount).mul(prices.get(b.asset)!.value).toFixed()
        : null,
    }));
  const combined = new Map<string, Decimal>();
  for (const b of balances)
    combined.set(
      b.asset,
      (combined.get(b.asset) ?? new Decimal(0)).plus(b.amount),
    );
  const total = balances.reduce(
    (n, b) => n.plus(b.valueUsd ?? 0),
    new Decimal(0),
  );
  const holdings: Holding[] = [...combined]
    .map(([asset, n]) => {
      const p = prices.get(asset);
      const value = p ? n.mul(p.value) : null;
      return {
        asset,
        amount: n.toFixed(),
        priceUsd: p?.value.toFixed() ?? null,
        valueUsd: value?.toFixed() ?? null,
        priceSource: p?.source ?? null,
        allocation:
          value && total.gt(0) ? value.div(total).mul(100).toFixed(4) : "0",
      };
    })
    .sort((a, b) => new Decimal(b.valueUsd ?? 0).cmp(a.valueUsd ?? 0));
  const exchangeTotals: Portfolio["exchangeTotals"] = {};
  for (const e of exchanges)
    exchangeTotals[e.id] = balances
      .filter((b) => b.exchange === e.id)
      .reduce((n, b) => n.plus(b.valueUsd ?? 0), new Decimal(0))
      .toFixed();
  return {
    example,
    updatedAt: iso(options.now),
    historyDays: options.historyDays,
    totalUsd: total.toFixed(),
    holdings,
    balances,
    exchanges: exchanges.map((e) => ({ ...e, prices: [] })),
    exchangeTotals,
    history: exchanges
      .flatMap((e) => e.history)
      .sort((a, b) => b.time.localeCompare(a.time)),
    warnings: [
      "USD estimates use the first available public price path. Stablecoins without an observed USD path are approximated at 1 USD. Prices are not executable quotes.",
      "Unpriced assets are excluded from totals and allocation. This is a holdings view, not net worth, profit/loss or a tax report.",
      ...(holdings.some((h) => h.valueUsd === null)
        ? ["Some assets have no price. The total is incomplete."]
        : []),
      ...(exchanges.some((e) => e.status !== "ok")
        ? [
            "Some exchanges are unavailable or not configured. The total includes only returned balances.",
          ]
        : []),
    ],
  };
}
export async function loadPortfolio(
  adapters: ExchangeAdapter[],
  options: LoadOptions,
  extra: ExchangeData[] = [],
): Promise<Portfolio> {
  const exchanges = await Promise.all(
    adapters.map(async (a) => {
      try {
        return await a.load(options);
      } catch (e) {
        return { ...empty(a.id, "error"), error: safeError(e) };
      }
    }),
  );
  return aggregate([...exchanges, ...extra], options);
}
