import { describe, expect, it } from "vitest";
import {
  binancePermissions,
  bybitPermissions,
  krakenPermissions,
} from "../src/core/permissions.js";
import {
  BinanceAdapter,
  type BinanceClient,
} from "../src/exchanges/binance.js";
import { BybitAdapter, type BybitClient } from "../src/exchanges/bybit.js";
import { KrakenAdapter, type KrakenClient } from "../src/exchanges/kraken.js";
import {
  binanceMock,
  bybitMock,
  krakenMock,
  bybit,
  kraken,
  options,
} from "./fixtures.js";
describe("permission evaluation", () => {
  it("accepts query-only keys for all three exchanges", () => {
    expect(binancePermissions({ enableReading: true }).status).toBe("verified");
    expect(
      bybitPermissions({ readOnly: 1, permissions: { Spot: ["SpotTrade"] } })
        .status,
    ).toBe("verified");
    expect(
      krakenPermissions({
        permissions: [
          "query-funds",
          "query-open-trades",
          "query-closed-trades",
          "query-ledger",
        ],
      }).status,
    ).toBe("verified");
  });
  it.each([
    "enableWithdrawals",
    "enableInternalTransfer",
    "enableMargin",
    "enableFutures",
    "permitsUniversalTransfer",
    "enableVanillaOptions",
    "enableSpotAndMarginTrading",
    "enableFixApiTrade",
    "enablePortfolioMarginTrading",
  ])("refuses Binance %s", (flag) => {
    expect(
      binancePermissions({ enableReading: true, [flag]: true }).status,
    ).toBe("blocked");
  });
  it.each(["Withdraw", "AccountTransfer", "SubMemberTransfer"])(
    "refuses Bybit wallet %s even with readOnly set",
    (flag) => {
      expect(
        bybitPermissions({ readOnly: 1, permissions: { Wallet: [flag] } })
          .status,
      ).toBe("blocked");
    },
  );
  it("refuses Bybit read-write keys", () =>
    expect(bybitPermissions({ readOnly: 0, permissions: {} }).status).toBe(
      "blocked",
    ));
  it.each([
    "modify-trades",
    "cancel-trades",
    "create-orders",
    "close-orders",
    "withdraw-funds",
    "add-withdraw-address",
    "transfer-funds",
    "earn",
    "stake",
  ])("refuses Kraken %s", (flag) => {
    expect(
      krakenPermissions({ permissions: ["query-funds", flag] }).status,
    ).toBe("blocked");
  });
  it("mentions unknown non-query Kraken permissions without disclosing raw values", () => {
    const result = krakenPermissions({
      permissions: ["query-funds", "export-data", "deposit-funds"],
    });
    expect(result.warnings[0]).toContain("2 unrecognised");
  });
});
describe("adapters check permissions before reading private data", () => {
  for (const write of ["trade", "withdraw"]) {
    it(`Binance ${write} enabled stops account reads`, async () => {
      const c = binanceMock();
      c.getApiKeyPermissions.mockResolvedValue({
        enableReading: true,
        [write === "trade"
          ? "enableSpotAndMarginTrading"
          : "enableWithdrawals"]: true,
      });
      const r = await new BinanceAdapter(c as unknown as BinanceClient).load(
        options,
      );
      expect(r.status).toBe("blocked");
      expect(c.getAccountInformation).not.toHaveBeenCalled();
      expect(r.balances).toEqual([]);
    });
    it(`Bybit ${write} enabled stops account reads`, async () => {
      const c = bybitMock();
      c.getQueryApiKey.mockResolvedValue(
        bybit({
          readOnly: write === "trade" ? 0 : 1,
          permissions: { Wallet: write === "withdraw" ? ["Withdraw"] : [] },
        }),
      );
      const r = await new BybitAdapter(c as unknown as BybitClient).load(
        options,
      );
      expect(r.status).toBe("blocked");
      expect(c.getWalletBalance).not.toHaveBeenCalled();
    });
    it(`Kraken ${write} enabled stops account reads`, async () => {
      const c = krakenMock();
      c.getApiKeyInfo.mockResolvedValue(
        kraken({
          permissions: [write === "trade" ? "modify-trades" : "withdraw-funds"],
        }),
      );
      const r = await new KrakenAdapter(c as unknown as KrakenClient).load(
        options,
      );
      expect(r.status).toBe("blocked");
      expect(c.getAccountBalance).not.toHaveBeenCalled();
    });
  }
  it("failed Binance check warns but permits balances", async () => {
    const c = binanceMock();
    c.getApiKeyPermissions.mockRejectedValue(
      new Error("fixture-private-key-never-return"),
    );
    const r = await new BinanceAdapter(c as unknown as BinanceClient).load(
      options,
    );
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("unverified");
    expect(r.balances.length).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toContain("fixture-private");
  });
  it("nonzero Bybit permission retCode warns but permits balances", async () => {
    const c = bybitMock();
    c.getQueryApiKey.mockResolvedValue(bybit({}, 10003));
    const r = await new BybitAdapter(c as unknown as BybitClient).load(options);
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("unverified");
    expect(r.balances.length).toBeGreaterThan(0);
  });
  it("Kraken permission errors warn but permit balances", async () => {
    const c = krakenMock();
    c.getApiKeyInfo.mockResolvedValue(
      kraken({}, ["EGeneral:Permission denied"]),
    );
    const r = await new KrakenAdapter(c as unknown as KrakenClient).load(
      options,
    );
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("unverified");
    expect(r.balances.length).toBeGreaterThan(0);
  });
});
