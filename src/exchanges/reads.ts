import {
  amount,
  canonical,
  cursorPages,
  DAY,
  historyBudget,
  iso,
  optional,
  tradePair,
  windows,
} from "../core/common.js";
import type { ExchangeData, LoadOptions, Transaction } from "../core/types.js";

export function balance(
  data: ExchangeData,
  account: string,
  asset: string,
  quantity: string,
) {
  data.balances.push({
    exchange: data.id,
    account,
    asset: canonical(asset.toUpperCase()),
    amount: amount(quantity),
  });
}

export function pair(symbol: string) {
  const [base, quote] = symbol.toUpperCase().split(/[-_/]/);
  if (base && quote) return { base: canonical(base), quote: canonical(quote) };
  return tradePair(symbol.toUpperCase());
}

export function price(
  data: ExchangeData,
  symbol: string,
  value: string | number,
) {
  const market = pair(symbol);
  if (market && value)
    data.prices.push({
      ...market,
      price: amount(value),
      source: data.id + " spot",
    });
}

type Details = Partial<
  Pick<Transaction, "side" | "price" | "fee" | "feeAsset" | "cost" | "status">
>;
export function fill(
  symbol: string,
  id: string | number,
  time: number,
  quantity: string,
  details: Details,
  account = "Spot",
) {
  const market = pair(symbol);
  return {
    kind: "trade",
    account,
    source: "fills",
    id: String(id),
    time: iso(time),
    asset: market?.base ?? symbol.toUpperCase(),
    pair: market ? market.base + "/" + market.quote : symbol,
    amount: amount(quantity),
    ...details,
  };
}

export function funding(
  kind: "deposit" | "withdrawal",
  id: string | number,
  time: number,
  asset: string,
  quantity: string | number,
  details: Details = {},
) {
  return {
    kind,
    id: String(id),
    source: kind,
    account: "Funding",
    time: iso(time),
    asset: canonical(asset.toUpperCase()),
    amount: amount(quantity),
    ...details,
  };
}

type Period = { startTime: number; endTime: number };
type Page = { rows: Omit<Transaction, "exchange">[]; next?: string | null };
export function historyReader(data: ExchangeData, options: LoadOptions) {
  const request = historyBudget(options, data, 250);
  return async (
    label: string,
    fetch: (window: Period, cursor?: string) => Promise<Page>,
    windowDays?: number,
    retention = options.historyDays,
  ) => {
    const days = Math.min(retention, options.historyDays);
    if (days < options.historyDays)
      data.warnings.push(label + ": limited to the last " + days + " days.");
    const periods = windowDays
      ? windows({ ...options, historyDays: days }, windowDays)
      : [{ startTime: options.now - days * DAY, endTime: options.now }];
    await optional(
      data,
      label,
      async () => {
        for (const window of periods) {
          await cursorPages(
            options,
            data,
            label,
            async (cursor) => {
              await request();
              return fetch(window, cursor);
            },
            (row) => {
              const time = Date.parse(row.time);
              if (time >= window.startTime && time <= window.endTime)
                data.history.push({ ...row, exchange: data.id });
            },
          );
        }
      },
      undefined,
    );
  };
}

export function responseData<T>(
  response: { code: string | number; data: T },
  success: string | number,
) {
  if (response.code !== success) throw new Error("Request rejected");
  return response.data;
}
