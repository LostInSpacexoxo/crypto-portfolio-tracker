import "./disable-tracing.js";
import { MainClient } from "binance";
import { RestClientV5 } from "bybit-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { RestClient as Okx } from "okx-api";
import { RestClientV3 as Bitget } from "bitget-api";
import { SpotClient as Kucoin } from "kucoin-api";
import { CBAdvancedTradeClient } from "coinbase-api";
import { RestClient as Gate } from "gateio-api";
import { RestClient as Bitmart } from "bitmart-api";
import { SpotClient as Htx } from "@siebly/htx-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import {
  exchangeIds,
  type ExchangeAdapter,
  type ExchangeData,
  type ExchangeId,
} from "../core/types.js";
import { empty } from "../core/common.js";
import { BinanceAdapter } from "./binance.js";
import { BybitAdapter } from "./bybit.js";
import { KrakenAdapter } from "./kraken.js";
import { OkxAdapter } from "./okx.js";
import { BitgetAdapter } from "./bitget.js";
import { KucoinAdapter } from "./kucoin.js";
import { CoinbaseAdapter } from "./coinbase.js";
import { GateAdapter } from "./gate.js";
import { BitmartAdapter } from "./bitmart.js";
import { HtxAdapter } from "./htx.js";
import { HyperliquidAdapter } from "./hyperliquid.js";

const http = { timeout: 10_000, maxRedirects: 0 };
const keyPair = ["API_KEY", "API_SECRET"];
const withPassphrase = [...keyPair, "API_PASSPHRASE"];
interface Entry {
  fields: string[];
  create(...values: string[]): ExchangeAdapter;
}
export const registry: Record<ExchangeId, Entry> = {
  binance: {
    fields: keyPair,
    create: (api_key, api_secret) =>
      new BinanceAdapter(
        new MainClient({ api_key, api_secret, disableTimeSync: true }, http),
      ),
  },
  bybit: {
    fields: keyPair,
    create: (key, secret) =>
      new BybitAdapter(new RestClientV5({ key, secret }, http)),
  },
  kraken: {
    fields: keyPair,
    create: (apiKey, apiSecret) =>
      new KrakenAdapter(new Kraken({ apiKey, apiSecret }, http)),
  },
  okx: {
    fields: withPassphrase,
    create: (apiKey, apiSecret, apiPass) =>
      new OkxAdapter(new Okx({ apiKey, apiSecret, apiPass }, http)),
  },
  bitget: {
    fields: withPassphrase,
    create: (apiKey, apiSecret, apiPass) =>
      new BitgetAdapter(new Bitget({ apiKey, apiSecret, apiPass }, http)),
  },
  kucoin: {
    fields: withPassphrase,
    create: (apiKey, apiSecret, apiPassphrase) =>
      new KucoinAdapter(new Kucoin({ apiKey, apiSecret, apiPassphrase }, http)),
  },
  coinbase: {
    fields: ["KEY_NAME", "PRIVATE_KEY"],
    create: (apiKey, pem) =>
      new CoinbaseAdapter(
        new CBAdvancedTradeClient(
          { apiKey, apiSecret: pem.replace(/\\n/g, "\n") },
          http,
        ),
      ),
  },
  gate: {
    fields: keyPair,
    create: (apiKey, apiSecret) =>
      new GateAdapter(new Gate({ apiKey, apiSecret }, http), apiKey),
  },
  bitmart: {
    fields: [...keyPair, "API_MEMO"],
    create: (apiKey, apiSecret, apiMemo) =>
      new BitmartAdapter(new Bitmart({ apiKey, apiSecret, apiMemo }, http)),
  },
  htx: {
    fields: keyPair,
    create: (apiKey, apiSecret) =>
      new HtxAdapter(new Htx({ apiKey, apiSecret }, http), apiKey),
  },
  hyperliquid: {
    fields: ["ADDRESS"],
    create: (address) =>
      new HyperliquidAdapter(new Hyperliquid({}, http), address),
  },
};
export function configuredAdapters(
  localEnv: Record<string, string | undefined>,
) {
  const adapters: ExchangeAdapter[] = [],
    unavailable: ExchangeData[] = [];
  for (const id of exchangeIds) {
    const { fields, create } = registry[id];
    const names = fields.map((field) => id.toUpperCase() + "_" + field);
    const missing = names.filter((name) => !localEnv[name]?.trim());
    if (missing.length) {
      const data = empty(id, "not-configured");
      data.warnings.push(
        "Set " + missing.join(", ") + " in the local .env file.",
      );
      unavailable.push(data);
      continue;
    }
    try {
      adapters.push(create(...names.map((name) => localEnv[name]!)));
    } catch {
      const data = empty(id, "error");
      data.error =
        id === "hyperliquid"
          ? "Expected a public wallet address with 0x followed by 40 hex digits."
          : "Client configuration failed. Check this exchange’s local credentials.";
      unavailable.push(data);
    }
  }
  return { adapters, unavailable };
}
