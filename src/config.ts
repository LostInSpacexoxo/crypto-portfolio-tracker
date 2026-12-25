import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
export function boundedInteger(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new Error("Configuration number is outside its allowed range.");
  return n;
}
export function readConfig(root: string) {
  let local: Record<string, string | undefined> = {};
  try {
    const path = join(root, ".env");
    // Only keys in this file are eligible. Inherited credential variables are ignored.
    local = parseEnv(readFileSync(path, "utf8"));
    if (local.COINBASE_PRIVATE_KEY)
      local.COINBASE_PRIVATE_KEY = local.COINBASE_PRIVATE_KEY.replace(
        /\\n/g,
        "\n",
      );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT")
      throw new Error("Cannot read the local configuration file.");
  }
  return {
    local,
    demo: (process.env.DEMO_MODE ?? local.DEMO_MODE) === "1",
    host: (process.env.HOST ?? local.HOST) || "127.0.0.1",
    port: boundedInteger(process.env.PORT ?? local.PORT, 8787, 1, 65535),
    historyDays: boundedInteger(
      process.env.HISTORY_DAYS ?? local.HISTORY_DAYS,
      90,
      1,
      365,
    ),
    maxPages: boundedInteger(
      process.env.HISTORY_MAX_PAGES ?? local.HISTORY_MAX_PAGES,
      5,
      1,
      20,
    ),
    maxSymbols: boundedInteger(
      process.env.BINANCE_MAX_SYMBOLS ?? local.BINANCE_MAX_SYMBOLS,
      20,
      1,
      50,
    ),
  };
}
