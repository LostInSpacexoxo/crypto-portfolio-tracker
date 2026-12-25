import { examplePortfolio } from "../src/demo.js";
import { expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const expectedExchanges = [
  "binance",
  "bybit",
  "kraken",
  "okx",
  "bitget",
  "kucoin",
  "coinbase",
  "gate",
  "htx",
  "hyperliquid",
];

it("includes example balances and history for exactly the ten supported exchanges", () => {
  const portfolio = examplePortfolio();
  expect(portfolio.exchanges.map(({ id }) => id)).toEqual(expectedExchanges);
  expect(new Set(portfolio.balances.map(({ exchange }) => exchange))).toEqual(
    new Set(expectedExchanges),
  );
  expect(new Set(portfolio.history.map(({ exchange }) => exchange))).toEqual(
    new Set(expectedExchanges),
  );
});

it("demo inspection accepts relative files and rejects credential markers, key fields and external assets", async () => {
  const dir = await mkdtemp(join(tmpdir(), "demo-check-"));
  try {
    await writeFile(
      join(dir, "app.js"),
      "const examples = " + JSON.stringify(expectedExchanges),
    );
    const run = () =>
      spawnSync(process.execPath, ["scripts/check-demo.mjs", dir], {
        encoding: "utf8",
      });
    await writeFile(
      join(dir, "index.html"),
      '<script src="./app.js"></script>',
    );
    expect(run().status).toBe(0);
    await writeFile(
      join(dir, "app.js"),
      JSON.stringify(expectedExchanges.slice(1)),
    );
    expect(run().status).not.toBe(0);
    await writeFile(join(dir, "app.js"), JSON.stringify(expectedExchanges));
    for (const invalid of [
      '<input type="text">',
      '<script src="/app.js"></script>',
      '<script src="https://example.invalid/app.js"></script>',
      "KRAKEN_API_SECRET",
      "https://api.binance.com",
      "https://api.bybit.com",
      "https://api.kraken.com",
      "https://www.okx.com/api/v5",
      "https://api.bitget.com",
      "https://api.kucoin.eu",
      "https://api.coinbase.com",
      "https://api.gateio.ws",
      "https://api.huobi.pro",
      "https://api.hyperliquid.xyz/info",
      "COINBASE_PRIVATE_KEY",
      "COINBASE_KEY_NAME",
      "HYPERLIQUID_ADDRESS",
      "OKX_API_PASSPHRASE",
      "HTX_API_KEY",
      "A".repeat(64),
    ]) {
      await writeFile(join(dir, "index.html"), invalid);
      expect(run().status, invalid).not.toBe(0);
    }
  } finally {
    await rm(dir, { recursive: true });
  }
});
