export const exchangeIds = [
  "binance",
  "bybit",
  "kraken",
  "okx",
  "bitget",
  "kucoin",
  "coinbase",
  "gate",
  "bitmart",
  "htx",
  "hyperliquid",
] as const;
export type ExchangeId = (typeof exchangeIds)[number];
export interface Balance {
  exchange: ExchangeId;
  account: string;
  asset: string;
  amount: string;
}
export interface Transaction {
  id: string;
  exchange: ExchangeId;
  account: string;
  time: string;
  kind: string;
  asset: string;
  amount: string;
  pair?: string;
  side?: string;
  price?: string;
  cost?: string;
  fee?: string;
  feeAsset?: string;
  status?: string;
  source: string;
}
export interface PricePair {
  base: string;
  quote: string;
  price: string;
  source: string;
}
export interface Permission {
  status: "verified" | "unverified" | "blocked" | "public-address-only";
  warnings: string[];
}
export interface ExchangeData {
  id: ExchangeId;
  status: "ok" | "error" | "blocked" | "not-configured";
  permission: Permission;
  balances: Balance[];
  history: Transaction[];
  prices: PricePair[];
  warnings: string[];
  error?: string;
}
export interface LoadOptions {
  now: number;
  historyDays: number;
  maxPages: number;
  maxSymbols: number;
  requestDelayMs?: number;
}
export interface ExchangeAdapter {
  readonly id: ExchangeId;
  load(options: LoadOptions): Promise<ExchangeData>;
}
export interface ValuedBalance extends Balance {
  valueUsd: string | null;
}
export interface Holding {
  asset: string;
  amount: string;
  priceUsd: string | null;
  valueUsd: string | null;
  allocation: string;
  priceSource: string | null;
}
export interface Portfolio {
  example: boolean;
  updatedAt: string;
  historyDays: number;
  totalUsd: string;
  holdings: Holding[];
  balances: ValuedBalance[];
  exchanges: ExchangeData[];
  exchangeTotals: Partial<Record<ExchangeId, string>>;
  history: Transaction[];
  warnings: string[];
}
