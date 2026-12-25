import { Decimal } from "decimal.js";
import type {
  ExchangeData,
  ExchangeId,
  LoadOptions,
  Permission,
  Transaction,
} from "./types.js";
export { Decimal };
Decimal.set({ precision: 40 });
export const DAY = 86_400_000;
export const amount = (value: string | number) => {
  const n = new Decimal(value);
  if (!n.isFinite()) throw new Error("Invalid numeric data");
  return n.toFixed();
};
export const sum = (...values: (string | number)[]) =>
  values.reduce<Decimal>((a, v) => a.plus(amount(v)), new Decimal(0)).toFixed();
export const iso = (ms: number) => new Date(ms).toISOString();
export const canonical = (s: string) => ({ XBT: "BTC", XDG: "DOGE" })[s] ?? s;
export function empty(
  id: ExchangeId,
  status: ExchangeData["status"] = "ok",
): ExchangeData {
  return {
    id,
    status,
    permission: { status: "unverified", warnings: [] },
    balances: [],
    history: [],
    prices: [],
    warnings: [],
  };
}
// Deliberately discard the raw error, including SDK request headers, URLs and bodies.
export function safeError(_error: unknown): string {
  return "Exchange request failed. Check the local key, read permissions, network access and exchange availability.";
}
export async function permissionGate(
  check: () => Promise<Permission>,
): Promise<Permission> {
  try {
    return await check();
  } catch {
    return {
      status: "unverified",
      warnings: [
        "Key permissions could not be verified. Confirm that this key is read-only before continuing to use it.",
      ],
    };
  }
}
export async function optional<T>(
  data: ExchangeData,
  label: string,
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await fn();
  } catch {
    data.warnings.push(`${label} unavailable. ${safeError(null)}`);
    return fallback;
  }
}
export async function guarded(
  id: ExchangeId,
  check: () => Promise<Permission>,
  run: (data: ExchangeData) => Promise<void>,
): Promise<ExchangeData> {
  const data = empty(id);
  data.permission = await permissionGate(check);
  if (data.permission.status === "blocked") {
    data.status = "blocked";
    data.error =
      "READ-ONLY KEY REQUIRED. This key permits writes. Create a new read-only key.";
    return data;
  }
  try {
    await run(data);
  } catch (e) {
    data.status = "error";
    data.error = safeError(e);
  }
  return data;
}
export function* windows(options: LoadOptions, days: number) {
  const start = options.now - options.historyDays * DAY;
  for (let end = options.now; end >= start;) {
    const begin = Math.max(start, end - days * DAY + 1);
    yield { startTime: begin, endTime: end };
    end = begin - 1;
  }
}
export function historyBudget(
  options: LoadOptions,
  data: ExchangeData,
  delay: number,
) {
  let requests = 0;
  return async () => {
    if (requests++ >= 200) {
      if (
        !data.warnings.includes(
          "History request budget reached (200 requests); history is incomplete.",
        )
      )
        data.warnings.push(
          "History request budget reached (200 requests); history is incomplete.",
        );
      throw new Error("History budget reached");
    }
    const ms = options.requestDelayMs ?? delay;
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
  };
}
export function finishHistory(data: ExchangeData, options: LoadOptions) {
  const seen = new Set<string>();
  data.balances = data.balances.filter((b) => !new Decimal(b.amount).isZero());
  data.history = data.history
    .filter((t) => {
      const time = Date.parse(t.time);
      const key = `${t.source}:${t.id}`;
      if (
        time < options.now - options.historyDays * DAY ||
        time > options.now ||
        seen.has(key)
      )
        return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.time.localeCompare(a.time));
}
export async function cursorPages<T>(
  options: LoadOptions,
  data: ExchangeData,
  label: string,
  fetch: (cursor?: string) => Promise<{ rows: T[]; next?: string | null }>,
  consume: (row: T) => void,
) {
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (let page = 0; page < options.maxPages; page++) {
    const result = await fetch(cursor);
    result.rows.forEach(consume);
    if (!result.next) return;
    if (seen.has(result.next)) {
      data.warnings.push(`${label}: repeated cursor; history is incomplete.`);
      return;
    }
    seen.add(result.next);
    cursor = result.next;
  }
  data.warnings.push(`${label}: page limit reached; history is incomplete.`);
}
export function tradePair(
  symbol: string,
): { base: string; quote: string } | undefined {
  for (const quote of ["FDUSD", "USDT", "USDC", "USD", "BTC", "ETH", "EUR"]) {
    if (symbol.endsWith(quote) && symbol.length > quote.length)
      return { base: canonical(symbol.slice(0, -quote.length)), quote };
  }
}
export function transaction(
  exchange: ExchangeId,
  source: string,
  fields: Omit<Transaction, "exchange" | "source">,
): Transaction {
  return { exchange, source, ...fields };
}
