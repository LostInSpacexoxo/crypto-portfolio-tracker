import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readConfig } from "../src/config.js";
import { exchangeIds } from "../src/core/types.js";
import { configuredAdapters } from "../src/exchanges/registry.js";

const clients = vi.hoisted(() => ({
  binance: vi.fn(),
  bybit: vi.fn(),
  kraken: vi.fn(),
  okx: vi.fn(),
  bitget: vi.fn(),
  kucoin: vi.fn(),
  coinbase: vi.fn(),
  gate: vi.fn(),
  bitmart: vi.fn(),
  htx: vi.fn(),
  hyperliquid: vi.fn(),
}));
vi.mock("binance", () => ({ MainClient: clients.binance }));
vi.mock("bybit-api", () => ({ RestClientV5: clients.bybit }));
vi.mock("@siebly/kraken-api", () => ({ SpotClient: clients.kraken }));
vi.mock("okx-api", () => ({ RestClient: clients.okx }));
vi.mock("bitget-api", () => ({ RestClientV3: clients.bitget }));
vi.mock("kucoin-api", () => ({ SpotClient: clients.kucoin }));
vi.mock("coinbase-api", () => ({ CBAdvancedTradeClient: clients.coinbase }));
vi.mock("gateio-api", () => ({ RestClient: clients.gate }));
vi.mock("bitmart-api", () => ({ RestClient: clients.bitmart }));
vi.mock("@siebly/htx-api", () => ({ SpotClient: clients.htx }));
vi.mock("@siebly/hyperliquid-api", () => ({ RestClient: clients.hyperliquid }));

const address = "0x" + "0".repeat(40);
const env: Record<string, string> = {
  COINBASE_KEY_NAME: "fixture-name",
  COINBASE_PRIVATE_KEY: "line-one\\nline-two",
  HYPERLIQUID_ADDRESS: address,
  BITMART_API_MEMO: "fixture-memo",
};
for (const id of [
  "binance",
  "bybit",
  "kraken",
  "okx",
  "bitget",
  "kucoin",
  "gate",
  "bitmart",
  "htx",
]) {
  env[id.toUpperCase() + "_API_KEY"] = "fixture-key";
  env[id.toUpperCase() + "_API_SECRET"] = "fixture-secret";
}
for (const id of ["okx", "bitget", "kucoin"])
  env[id.toUpperCase() + "_API_PASSPHRASE"] = "fixture-pass";

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});
describe("local exchange registry", () => {
  it("reports all eleven empty configurations without constructing clients", () => {
    const result = configuredAdapters({});
    expect(result.adapters).toEqual([]);
    expect(result.unavailable.map((r) => r.id)).toEqual(exchangeIds);
    for (const r of result.unavailable) {
      expect(r.status).toBe("not-configured");
      expect(r.warnings.join(" ")).toContain(r.id.toUpperCase() + "_");
      expect(clients[r.id]).not.toHaveBeenCalled();
    }
  });
  it.each(Object.keys(env))("names the missing local field %s", (field) => {
    const result = configuredAdapters({ ...env, [field]: "  " });
    expect(result.adapters).toHaveLength(10);
    expect(result.unavailable).toHaveLength(1);
    expect(result.unavailable[0]).toMatchObject({
      status: "not-configured",
      warnings: [expect.stringContaining(field)],
    });
  });
  it("passes each SDK its verified options and zero redirects", () => {
    const local = { ...env };
    Object.defineProperty(local, "HYPERLIQUID_PRIVATE_KEY", {
      get() {
        throw new Error("unexpected lookup");
      },
    });
    const result = configuredAdapters(local);
    expect(result.unavailable).toEqual([]);
    expect(result.adapters.map((r) => r.id)).toEqual(exchangeIds);
    const auth = { apiKey: "fixture-key", apiSecret: "fixture-secret" };
    const http = { timeout: 10_000, maxRedirects: 0 };
    for (const id of ["gate", "kraken", "htx"] as const)
      expect(clients[id]).toHaveBeenCalledWith(auth, http);
    for (const id of ["okx", "bitget"] as const)
      expect(clients[id]).toHaveBeenCalledWith(
        { ...auth, apiPass: "fixture-pass" },
        http,
      );
    expect(clients.kucoin).toHaveBeenCalledWith(
      { ...auth, apiPassphrase: "fixture-pass" },
      http,
    );
    expect(clients.bitmart).toHaveBeenCalledWith(
      { ...auth, apiMemo: "fixture-memo" },
      http,
    );
    expect(clients.coinbase).toHaveBeenCalledWith(
      { apiKey: "fixture-name", apiSecret: "line-one\nline-two" },
      http,
    );
    expect(clients.hyperliquid).toHaveBeenCalledWith({}, http);
    expect(clients.bybit).toHaveBeenCalledWith(
      { key: "fixture-key", secret: "fixture-secret" },
      http,
    );
    expect(clients.binance).toHaveBeenCalledWith(
      {
        api_key: "fixture-key",
        api_secret: "fixture-secret",
        disableTimeSync: true,
      },
      http,
    );
  });
  it("keeps an invalid public address prominent and hides the input value", () => {
    const result = configuredAdapters({
      HYPERLIQUID_ADDRESS: "fixture-invalid",
    });
    expect(result.unavailable.at(-1)).toMatchObject({
      id: "hyperliquid",
      status: "error",
      error: expect.stringContaining("public wallet address"),
    });
    expect(JSON.stringify(result.unavailable)).not.toContain("fixture-invalid");
  });
});
describe("project .env", () => {
  it.each([
    "line-one\\nline-two",
    '"line-one\\nline-two"',
    "'line-one\\nline-two'",
    '"line-one\nline-two"',
  ])("parses local PEM form %j", async (value) => {
    vi.stubEnv("COINBASE_KEY_NAME", "inherited-name");
    vi.stubEnv("HTX_API_KEY", "inherited-key");
    vi.stubEnv("PORT", "8888");
    const dir = await mkdtemp(join(tmpdir(), "portfolio-config-"));
    try {
      expect(readConfig(dir).local).toEqual({});
      await writeFile(
        join(dir, ".env"),
        "COINBASE_KEY_NAME=local-name\nCOINBASE_PRIVATE_KEY=" +
          value +
          "\nPORT=9999\nBITMART_API_MEMO=keep\\ntext\n",
      );
      const config = readConfig(dir);
      expect(config.local).toMatchObject({
        COINBASE_KEY_NAME: "local-name",
        COINBASE_PRIVATE_KEY: "line-one\nline-two",
        BITMART_API_MEMO: "keep\\ntext",
      });
      expect(config.local.HTX_API_KEY).toBeUndefined();
      expect(config.port).toBe(8888);
      expect(process.env.COINBASE_KEY_NAME).toBe("inherited-name");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
