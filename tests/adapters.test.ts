import { describe, expect, it } from "vitest";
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
  now,
} from "./fixtures.js";
import { DAY } from "../src/core/common.js";
describe("normalised adapter snapshots", () => {
  it("Binance sums locked/funding amounts and normalises all history including UTC withdrawals", async () => {
    const c = binanceMock();
    const r = await new BinanceAdapter(c as unknown as BinanceClient).load(
      options,
    );
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("verified");
    expect(r.balances.map((b) => [b.asset, b.amount, b.account])).toEqual([
      ["BTC", "0.3", "Spot"],
      ["USDT", "16", "Funding"],
    ]);
    expect(r.history).toHaveLength(3);
    expect(r.history.find((t) => t.kind === "withdrawal")).toMatchObject({
      time: "2026-12-25T01:02:03.000Z",
      amount: "2",
      fee: "0.1",
      feeAsset: "USDT",
    });
    expect(r.history.find((t) => t.kind === "trade")).toMatchObject({
      pair: "BTC/USDT",
      side: "buy",
      amount: "0.1",
      cost: "8000",
    });
    expect(c.getAccountTradeList).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: "BTCUSDT", limit: 1000 }),
    );
    expect(r.prices[0]).toMatchObject({
      base: "BTC",
      quote: "USDT",
      price: "80000",
    });
  });
  it("Binance funding and price failure leave spot balances visible", async () => {
    const c = binanceMock();
    c.getFundingAsset.mockRejectedValue(new Error("private"));
    c.getSymbolPriceTicker.mockRejectedValue(new Error("private"));
    const r = await new BinanceAdapter(c as unknown as BinanceClient).load(
      options,
    );
    expect(r.status).toBe("ok");
    expect(r.balances).toHaveLength(1);
    expect(r.warnings.join(" ")).toContain("Funding balance unavailable");
    expect(r.prices).toEqual([]);
  });
  it("Bybit uses walletBalance, not equity or usdValue, and normalises history", async () => {
    const r = await new BybitAdapter(
      bybitMock() as unknown as BybitClient,
    ).load(options);
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("verified");
    expect(r.balances.map((b) => [b.asset, b.amount])).toEqual([
      ["ETH", "1.2"],
      ["USDC", "20"],
    ]);
    expect(r.history).toHaveLength(3);
    expect(r.history.find((t) => t.kind === "deposit")).toMatchObject({
      amount: "1",
      fee: "0.01",
    });
    expect(r.history.find((t) => t.kind === "withdrawal")).toMatchObject({
      amount: "0.2",
      fee: "0.001",
    });
    expect(r.history.find((t) => t.kind === "trade")).toMatchObject({
      pair: "ETH/USDT",
      side: "buy",
      feeAsset: "USDT",
      cost: "300",
    });
    expect(JSON.stringify(r)).not.toContain("fixture-private");
  });
  it("Bybit classic fallback checks retCode; funding failure is optional", async () => {
    const c = bybitMock();
    c.getWalletBalance.mockResolvedValueOnce(bybit({}, 10001));
    c.getAllCoinsBalance.mockResolvedValue(bybit({}, 10003));
    const r = await new BybitAdapter(c as unknown as BybitClient).load(options);
    expect(c.getWalletBalance).toHaveBeenNthCalledWith(2, {
      accountType: "SPOT",
    });
    expect(r.status).toBe("ok");
    expect(r.balances[0].account).toBe("SPOT");
    expect(r.balances).toHaveLength(1);
    expect(r.warnings.join(" ")).toContain("Funding balance unavailable");
  });
  it("Bybit nonzero retCode on both wallet attempts produces a per-exchange error", async () => {
    const c = bybitMock();
    c.getWalletBalance.mockResolvedValue(bybit({}, 10003));
    const r = await new BybitAdapter(c as unknown as BybitClient).load(options);
    expect(r.status).toBe("error");
    expect(r.error).toContain("Exchange request failed");
  });
  it("Bybit rejects errors on public prices and every history endpoint", async () => {
    const c = bybitMock();
    for (const fn of [
      c.getTickers,
      c.getDepositRecords,
      c.getWithdrawalRecords,
      c.getExecutionList,
    ])
      fn.mockResolvedValue(bybit({}, 10003));
    const r = await new BybitAdapter(c as unknown as BybitClient).load(options);
    expect(r.status).toBe("ok");
    expect(r.prices).toEqual([]);
    expect(r.history).toEqual([]);
    expect(r.warnings.join(" ")).toContain("trade history unavailable");
  });
  it("Kraken maps asset codes/suffixes, trades and signed ledger entries; falls back on permission errors", async () => {
    const r = await new KrakenAdapter(
      krakenMock() as unknown as KrakenClient,
    ).load(options);
    expect(r.status).toBe("ok");
    expect(r.permission.status).toBe("verified");
    expect(r.balances.map((b) => [b.asset, b.account])).toEqual([
      ["BTC", "Spot"],
      ["ETH", "Spot / S"],
      ["USD", "Spot"],
      ["DOGE", "Spot"],
    ]);
    expect(r.history).toHaveLength(3);
    expect(r.history.find((t) => t.kind === "withdrawal")).toMatchObject({
      amount: "-1",
      source: "ledger",
    });
    expect(r.history.find((t) => t.kind === "trade")).toMatchObject({
      pair: "BTC/USD",
      asset: "BTC",
      amount: "0.01",
      feeAsset: "USD",
    });
    expect(r.warnings.join(" ")).toContain("using deposit ledger entries");
    expect(JSON.stringify(r)).not.toContain("fixture-private");
  });
  it("Kraken handles keyed funding-status arrays and cursor pages when ledger is unavailable", async () => {
    const c = krakenMock();
    c.getLedgersInfo.mockResolvedValue(kraken({}, ["Query ledger required"]));
    const row = {
      refid: "d1",
      time: now / 1000,
      asset: "XXBT",
      amount: "1",
      fee: "0",
      status: "Success",
    };
    c.getDepositsStatus
      .mockResolvedValueOnce(kraken({ deposits: [row], cursor: "next" }))
      .mockResolvedValue(
        kraken({ deposits: [{ ...row, refid: "d2" }], cursor: "" }),
      );
    c.getWithdrawalsStatus.mockResolvedValue(
      kraken({ withdrawals: [{ ...row, refid: "w1" }], cursor: "" }),
    );
    const r = await new KrakenAdapter(c as unknown as KrakenClient).load(
      options,
    );
    expect(c.getDepositsStatus).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: "next" }),
    );
    expect(r.history.filter((t) => t.kind === "deposit")).toHaveLength(2);
    expect(r.history.find((t) => t.kind === "withdrawal")?.source).toBe(
      "withdrawal-status",
    );
  });
  it("Kraken retains a successful funding-status page if a later page fails without ledger coverage", async () => {
    const c = krakenMock();
    c.getLedgersInfo.mockResolvedValue(kraken({}, ["Permission denied"]));
    c.getDepositsStatus
      .mockResolvedValueOnce(
        kraken({
          deposits: [
            {
              refid: "d1",
              time: now / 1000,
              asset: "XXBT",
              amount: "1",
              fee: "0",
              status: "Success",
            },
          ],
          cursor: "next",
        }),
      )
      .mockRejectedValue(new Error("Unavailable"));
    const r = await new KrakenAdapter(c as unknown as KrakenClient).load(
      options,
    );
    expect(r.history.filter((t) => t.kind === "deposit")).toHaveLength(1);
    expect(r.warnings.join(" ")).toContain("status pages already returned");
  });
  it("Kraken avoids duplicate funding events when ledger and status both return them", async () => {
    const c = krakenMock();
    c.getDepositsStatus.mockResolvedValue(
      kraken({
        deposits: [
          {
            refid: "d1",
            time: now / 1000,
            asset: "XXBT",
            amount: "0.1",
            fee: "0",
            status: "Success",
          },
        ],
      }),
    );
    const r = await new KrakenAdapter(c as unknown as KrakenClient).load(
      options,
    );
    expect(r.history.filter((t) => t.kind === "deposit")).toHaveLength(1);
  });
});
describe("history bounds", () => {
  it("Bybit uses sub-30-day funding windows and sub-7-day execution windows over the entire 90-day range", async () => {
    const c = bybitMock();
    await new BybitAdapter(c as unknown as BybitClient).load({
      ...options,
      historyDays: 90,
    });
    expect(c.getExecutionList.mock.calls).toHaveLength(13);
    expect(c.getDepositRecords.mock.calls).toHaveLength(4);
    for (const fn of [
      c.getDepositRecords,
      c.getWithdrawalRecords,
      c.getExecutionList,
    ]) {
      const limit = fn === c.getExecutionList ? 7 : 30;
      for (const [params] of fn.mock.calls)
        expect(params.endTime - params.startTime).toBeLessThan(limit * DAY);
      const oldest = fn.mock.calls.at(-1)![0];
      expect(oldest.startTime).toBe(now - 90 * DAY);
    }
  });
  it("Bybit follows cursor and warns at the page cap while preserving rows", async () => {
    const c = bybitMock();
    c.getDepositRecords.mockResolvedValue(
      bybit({
        rows: [
          {
            id: "d1",
            coin: "ETH",
            amount: "1",
            successAt: String(now),
            depositFee: "0",
            status: 3,
          },
        ],
        nextPageCursor: "more",
      }),
    );
    const r = await new BybitAdapter(c as unknown as BybitClient).load(options);
    expect(c.getDepositRecords).toHaveBeenCalledTimes(2);
    expect(c.getDepositRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: "more" }),
    );
    expect(r.history.filter((t) => t.kind === "deposit")).toHaveLength(1);
    expect(r.warnings.join(" ")).toContain("repeated cursor");
  });
  it("Binance paginates deposits with offset and trades by fromId, filtering next-window trades", async () => {
    const c = binanceMock();
    c.getDepositHistory
      .mockResolvedValueOnce(
        Array.from({ length: 1000 }, (_, i) => ({
          id: `d${i}`,
          coin: "BTC",
          amount: "0.1",
          insertTime: now - 1000,
          status: 1,
        })),
      )
      .mockResolvedValue([]);
    const trade = {
      symbol: "BTCUSDT",
      time: now - 2000,
      qty: "0.1",
      price: "80000",
      quoteQty: "8000",
      commission: "0",
      commissionAsset: "BTC",
      isBuyer: false,
    };
    c.getAccountTradeList
      .mockResolvedValueOnce(
        Array.from({ length: 1000 }, (_, id) => ({ ...trade, id })),
      )
      .mockResolvedValue([{ ...trade, id: 1000, time: now + 1000 }]);
    const r = await new BinanceAdapter(c as unknown as BinanceClient).load(
      options,
    );
    expect(c.getDepositHistory).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ offset: 1000 }),
    );
    expect(c.getAccountTradeList).toHaveBeenNthCalledWith(2, {
      symbol: "BTCUSDT",
      fromId: 1000,
      limit: 1000,
    });
    expect(r.history.filter((t) => t.kind === "trade")).toHaveLength(1000);
  });
  it("Kraken follows ledger and trade cursors", async () => {
    const c = krakenMock();
    c.getLedgersInfo.mockResolvedValueOnce(
      kraken({ ledger: {}, cursor: { next: "ledger-page-2" } }),
    );
    c.getTradesHistory.mockResolvedValueOnce(
      kraken({ trades: {}, cursor: { next: "trade-page-2" } }),
    );
    await new KrakenAdapter(c as unknown as KrakenClient).load(options);
    expect(c.getLedgersInfo).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ with_cursor: true, cursor: "ledger-page-2" }),
    );
    expect(c.getTradesHistory).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ with_cursor: true, cursor: "trade-page-2" }),
    );
  });
});
