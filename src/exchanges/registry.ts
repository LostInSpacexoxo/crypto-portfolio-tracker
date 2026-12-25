import { MainClient } from "binance";
import { RestClientV5 } from "bybit-api";
import { SpotClient } from "@siebly/kraken-api";
import type {
  ExchangeAdapter,
  ExchangeData,
  ExchangeId,
} from "../core/types.js";
import { empty } from "../core/common.js";
import { BinanceAdapter } from "./binance.js";
import { BybitAdapter } from "./bybit.js";
import { KrakenAdapter } from "./kraken.js";
interface Credentials {
  key: string;
  secret: string;
}
const requestOptions = { timeout: 10_000, maxRedirects: 0 };
export const registry: Record<
  ExchangeId,
  (credentials: Credentials) => ExchangeAdapter
> = {
  binance: ({ key, secret }) =>
    new BinanceAdapter(
      new MainClient(
        { api_key: key, api_secret: secret, disableTimeSync: true },
        requestOptions,
      ),
    ),
  bybit: ({ key, secret }) =>
    new BybitAdapter(new RestClientV5({ key, secret }, requestOptions)),
  kraken: ({ key, secret }) =>
    new KrakenAdapter(
      new SpotClient({ apiKey: key, apiSecret: secret }, requestOptions),
    ),
};
export function configuredAdapters(
  localEnv: Record<string, string | undefined>,
): { adapters: ExchangeAdapter[]; unavailable: ExchangeData[] } {
  const adapters: ExchangeAdapter[] = [],
    unavailable: ExchangeData[] = [];
  for (const id of Object.keys(registry) as ExchangeId[]) {
    const prefix = id.toUpperCase();
    const key = localEnv[`${prefix}_API_KEY`],
      secret = localEnv[`${prefix}_API_SECRET`];
    if (!key || !secret) {
      const data = empty(id, "not-configured");
      data.warnings.push(
        "Not configured. Set both local credentials to include this exchange.",
      );
      unavailable.push(data);
    } else {
      try {
        adapters.push(registry[id]({ key, secret }));
      } catch {
        const data = empty(id, "error");
        data.error =
          "Client configuration failed. Check this exchange’s local credentials.";
        unavailable.push(data);
      }
    }
  }
  return { adapters, unavailable };
}
