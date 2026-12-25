import { describe, expect, it, vi } from "vitest";
import { aggregate } from "../src/core/portfolio.js";
import { DAY } from "../src/core/common.js";
import { OkxAdapter } from "../src/exchanges/okx.js";
import { BitgetAdapter } from "../src/exchanges/bitget.js";
import { KucoinAdapter } from "../src/exchanges/kucoin.js";
import { CoinbaseAdapter } from "../src/exchanges/coinbase.js";
import { GateAdapter } from "../src/exchanges/gate.js";
import { BitmartAdapter } from "../src/exchanges/bitmart.js";
import { HtxAdapter } from "../src/exchanges/htx.js";
import { HyperliquidAdapter } from "../src/exchanges/hyperliquid.js";
import { now, options } from "./fixtures.js";

const mock = (value: unknown) => vi.fn().mockResolvedValue(value);
const wrapped = (code: string | number, data: unknown) => ({ code, data });
const rejected = new Error(
  "fixture-sensitive-header fixture-sensitive-PEM fixture-passphrase",
);
const key = "fixture-key-identifier";
const user = "0x" + "0".repeat(40);
const time = String(now);
const commonTrade = {
  symbol: "BTC-USDT",
  side: "buy",
  price: "10",
  size: "0.25",
  fee: "0.01",
  tradeId: "fill",
};
const commonFunding = {
  id: "record",
  currency: "USDT",
  amount: "4",
  fee: "0.01",
  status: "done",
  createdAt: now,
};
const permission = (method: ReturnType<typeof mock>, unsafe: unknown[]) => ({
  method,
  unsafe,
});

function okx() {
  const grant = (perm: string) => [{ perm }];
  const r = { ts: time, state: "2", ccy: "USDT", amt: "4" };
  const c = {
    getAccountConfiguration: mock(grant("read_only")),
    getBalance: mock([{ details: [{ ccy: "BTC", cashBal: "2" }] }]),
    getBalances: mock([{ ccy: "USDT", bal: "1" }]),
    getTickers: mock([{ instId: "BTC-USDT", last: "10" }]),
    getFillsHistory: mock([
      {
        instId: "BTC-USDT",
        billId: "fill",
        side: "buy",
        ts: time,
        fillSz: "0.25",
        fillPx: "10",
      },
    ]),
    getDepositHistory: mock([{ ...r, depId: "in" }]),
    getWithdrawalHistory: mock([{ ...r, wdId: "out" }]),
  };
  return {
    c,
    adapter: new OkxAdapter(c),
    check: permission(
      c.getAccountConfiguration,
      ["trade", "withdraw"].map((v) => grant("read_only," + v)),
    ),
    balances: c.getBalance,
    prices: c.getTickers,
    value: "21",
  };
}
function bitget() {
  const result = (v: unknown) => wrapped("00000", v);
  const grant = (permType: string, permissions: string[]) =>
    result({ permType, permissions });
  const r = {
    recordId: "record",
    orderId: "111",
    coin: "usdt",
    createdTime: time,
    size: "4",
    status: "success",
  };
  const c = {
    getAccountInfo: mock(grant("read_only", ["uta_mgt"])),
    getBalances: mock(result({ assets: [{ coin: "BTC", balance: "2" }] })),
    getFundingAssets: mock(result([{ coin: "USDT", balance: "1" }])),
    getTickers: mock(result([{ symbol: "BTCUSDT", lastPrice: "10" }])),
    getTradeFills: mock(
      result({
        list: [
          {
            symbol: "BTCUSDT",
            execId: "fill",
            side: "buy",
            execPrice: "10",
            execQty: "0.25",
            feeDetail: [],
            createdTime: time,
          },
        ],
      }),
    ),
    getDepositRecords: mock(result([r])),
    getWithdrawRecords: mock(result([{ ...r, fee: "0.01" }])),
  };
  return {
    c,
    adapter: new BitgetAdapter(c),
    check: permission(c.getAccountInfo, [
      grant("read_and_write", []),
      ...["uta_trade", "withdraw", "transfer"].map((v) =>
        grant("read_only", [v]),
      ),
    ]),
    balances: c.getBalances,
    prices: c.getTickers,
    value: "21",
  };
}
function kucoin() {
  const result = (v: unknown) => wrapped("200000", v);
  const grant = (permission: string) => result({ permission });
  const page = result({ currentPage: 1, totalPage: 1, items: [commonFunding] });
  const c = {
    getApikeyInfo: mock(grant("General")),
    getBalances: mock(
      result([
        { type: "trade", currency: "BTC", balance: "2" },
        { type: "main", currency: "USDT", balance: "1" },
      ]),
    ),
    getTickers: mock(result({ ticker: [{ symbol: "BTC-USDT", last: "10" }] })),
    getHFFilledOrders: mock(
      result({ items: [{ ...commonTrade, createdAt: now }] }),
    ),
    getDeposits: mock(page),
    getWithdrawals: mock(page),
  };
  return {
    c,
    adapter: new KucoinAdapter(c),
    check: permission(
      c.getApikeyInfo,
      ["Spot", "Withdrawal", "Transfer"].map((v) => grant("General," + v)),
    ),
    balances: c.getBalances,
    prices: c.getTickers,
    value: "21",
  };
}
function coinbase() {
  const grant = { can_view: true, can_trade: false, can_transfer: false };
  const c = {
    getApiKeyPermissions: mock(grant),
    getAccounts: mock({
      accounts: [
        {
          currency: "BTC",
          hold: { value: "0.5" },
          available_balance: { value: "1.5" },
        },
      ],
    }),
    getPublicProducts: mock({
      products: [
        { base_currency_id: "BTC", quote_currency_id: "USD", price: "10" },
      ],
    }),
    getFills: mock({
      fills: [
        {
          entry_id: "fill",
          product_id: "BTC-USD",
          size: "2.5",
          price: "10",
          size_in_quote: true,
          trade_time: new Date(now).toISOString(),
          side: "BUY",
        },
      ],
    }),
  };
  return {
    c,
    adapter: new CoinbaseAdapter(c),
    check: permission(c.getApiKeyPermissions, [
      { ...grant, can_trade: true },
      { ...grant, can_transfer: true },
      { ...grant, can_view: false },
    ]),
    balances: c.getAccounts,
    prices: c.getPublicProducts,
    value: "20",
  };
}
function gate() {
  const grant = (read_only: boolean) => [
    { key, perms: [{ name: "spot", read_only }] },
  ];
  const r = { ...commonFunding, timestamp: String(now / 1000) };
  const c = {
    getAccountMainKeys: mock(grant(true)),
    getSpotAccounts: mock([
      { currency: "BTC", available: "1.5", locked: "0.5" },
    ]),
    getSpotTicker: mock([{ currency_pair: "BTC_USDT", last: "10" }]),
    getSpotTradingHistory: mock([
      {
        ...commonTrade,
        id: "fill",
        currency_pair: "BTC_USDT",
        create_time_ms: time,
        amount: "0.25",
      },
    ]),
    getDepositRecords: mock([r]),
    getWithdrawalRecords: mock([r]),
  };
  return {
    c,
    adapter: new GateAdapter(c, key),
    check: permission(c.getAccountMainKeys, [grant(false)]),
    balances: c.getSpotAccounts,
    prices: c.getSpotTicker,
    value: "20",
  };
}
function bitmart() {
  const result = (v: unknown) => wrapped(1000, v);
  const grant = (permissions: string[]) => ({
    success: true,
    data: {
      api_keys: [
        { is_current: false, permissions: ["withdraw"] },
        { is_current: true, permissions },
      ],
    },
  });
  const c = {
    getAccountInfoV1: mock(grant(["read_only"])),
    getSpotWalletBalanceV1: mock(
      result({ wallet: [{ id: "BTC", available: "1.5", frozen: "0.5" }] }),
    ),
    getSpotTickersV3: mock(result([["BTC_USDT", "10"]])),
    getSpotAccountTradesV4: mock(
      result([{ ...commonTrade, symbol: "BTC_USDT", createTime: now }]),
    ),
    getDepositWithdrawHistoryV2: mock(
      result({
        records: [
          {
            deposit_id: "in",
            withdraw_id: "out",
            currency: "USDT",
            apply_time: now,
            arrival_amount: "4",
            status: 3,
          },
        ],
      }),
    ),
  };
  return {
    c,
    adapter: new BitmartAdapter(c),
    check: permission(
      c.getAccountInfoV1,
      ["spot_trade", "withdraw", "transfer"].map((v) =>
        grant(["read_only", v]),
      ),
    ),
    balances: c.getSpotWalletBalanceV1,
    prices: c.getSpotTickersV3,
    value: "20",
  };
}
function htx() {
  const result = (data: unknown) => ({ status: "ok", data });
  const grant = (permission: string) =>
    wrapped(200, [{ accessKey: key, permission }]);
  const c = {
    getUserUid: mock(wrapped(200, 1)),
    getSubUserApiKey: mock(grant("readOnly")),
    getAccounts: mock(result([{ id: 1, type: "spot", state: "working" }])),
    getAccountBalance: mock(
      result({ list: [{ currency: "btc", type: "trade", balance: "2" }] }),
    ),
    getTickers: mock(result([{ symbol: "btcusdt", close: 10 }])),
    getMatchResults: mock(
      result([
        {
          id: 1,
          symbol: "btcusdt",
          type: "buy-market",
          "created-at": now,
          "filled-amount": "0.25",
          price: "10",
        },
      ]),
    ),
    getDepositWithdrawHistory: mock(
      result([
        {
          id: 1,
          "created-at": now,
          currency: "usdt",
          amount: 4,
          state: "safe",
          fee: 0,
        },
      ]),
    ),
  };
  return {
    c,
    adapter: new HtxAdapter(c, key),
    check: permission(
      c.getSubUserApiKey,
      ["trade", "withdraw", "transfer"].map((v) => grant("readOnly," + v)),
    ),
    balances: c.getAccounts,
    prices: c.getTickers,
    value: "20",
  };
}
function hyperliquid() {
  const c = {
    getSpotBalances: mock({ balances: [{ coin: "BTC", total: "2" }] }),
    getUserAbstraction: mock("default"),
    getPerpAccountSummary: mock({ marginSummary: { accountValue: "1" } }),
    getSpotMetadata: mock({
      tokens: [
        { name: "BTC", index: 3 },
        { name: "USDC", index: 0 },
      ],
      universe: [{ index: 5, name: "@5", tokens: [3, 0] }],
    }),
    getAllMids: mock({ "@5": "10", BTC: "9999" }),
    getUserFillsByTime: mock([
      { coin: "@5", tid: 1, time: now, side: "B", sz: "0.25", px: "10" },
    ]),
    getUserNonFundingLedgerUpdates: mock(
      ["deposit", "withdraw"].map((type) => ({
        hash: type,
        time: now,
        delta: { type, usdc: "4", fee: "0.01" },
      })),
    ),
  };
  return {
    c,
    adapter: new HyperliquidAdapter(c, user),
    balances: c.getSpotBalances,
    prices: c.getAllMids,
    value: "21",
  };
}

const privateFixtures = { okx, bitget, kucoin, coinbase, gate, bitmart, htx };
for (const [id, fixture] of Object.entries({
  ...privateFixtures,
  hyperliquid,
})) {
  describe(id, () => {
    it("values balances and normalizes personal activity", async () => {
      const { adapter, value } = fixture();
      const data = await adapter.load(options);
      expect(data.status).toBe("ok");
      expect(data.permission.status).toBe(
        id === "hyperliquid" ? "public-address-only" : "verified",
      );
      expect(aggregate([data], options).totalUsd).toBe(value);
      expect(data.history.find((r) => r.kind === "trade")).toMatchObject({
        asset: "BTC",
        amount: "0.25",
        side: "buy",
        price: "10",
        time: new Date(now).toISOString(),
      });
      if (id === "coinbase") {
        expect(data.history).toHaveLength(1);
        expect(data.warnings.join(" ")).toContain("withdrawal history");
      } else {
        for (const kind of ["deposit", "withdrawal"])
          expect(data.history.find((r) => r.kind === kind)).toMatchObject({
            asset: id === "hyperliquid" ? "USDC" : "USDT",
            amount: "4",
          });
      }
    });
    it("keeps balances when prices fail and sanitizes the warning", async () => {
      const { adapter, prices } = fixture();
      prices.mockRejectedValue(rejected);
      const data = await adapter.load(options);
      expect(data.status).toBe("ok");
      expect(data.balances.length).toBeGreaterThan(0);
      expect(data.warnings.join(" ")).toContain("unavailable");
      expect(JSON.stringify(data)).not.toContain("fixture-");
    });
    it("sanitizes required balance failures", async () => {
      const { adapter, balances } = fixture();
      balances.mockRejectedValue(rejected);
      const data = await adapter.load(options);
      expect(data.status).toBe("error");
      expect(JSON.stringify(data)).not.toContain("fixture-");
    });
    it("drops records outside the requested snapshot", async () => {
      const data = await fixture().adapter.load({ ...options, now: now - 1 });
      expect(data.history).toEqual([]);
    });
  });
}
for (const [id, fixture] of Object.entries(privateFixtures)) {
  describe(id + " permission gate", () => {
    it("refuses each unsafe grant before balance reads", async () => {
      const { adapter, balances, check } = fixture();
      for (const unsafe of check.unsafe) {
        check.method.mockResolvedValue(unsafe);
        expect((await adapter.load(options)).status).toBe("blocked");
      }
      expect(balances).not.toHaveBeenCalled();
    });
    it("continues after an unavailable or malformed permission lookup", async () => {
      const { adapter, check } = fixture();
      check.method.mockRejectedValueOnce(rejected).mockResolvedValue({});
      for (let i = 0; i < 2; i++) {
        const data = await adapter.load(options);
        expect(data.status).toBe("ok");
        expect(data.permission.status).toBe("unverified");
        expect(data.permission.warnings.join(" ")).toContain(
          "could not be verified",
        );
        expect(JSON.stringify(data)).not.toContain("fixture-");
      }
    });
  });
}
it("does not attribute another account key's grants to the configured key", async () => {
  const g = gate(),
    h = htx();
  g.c.getAccountMainKeys.mockResolvedValue([
    { key: "masked", perms: [{ read_only: true }] },
  ]);
  h.c.getSubUserApiKey.mockResolvedValue(
    wrapped(200, [{ accessKey: "masked", permission: "readOnly" }]),
  );
  for (const { adapter } of [g, h])
    expect((await adapter.load(options)).permission.status).toBe("unverified");
});
it("caps OKX fill pages by bill ID and the 90-day cutoff", async () => {
  const { c, adapter } = okx();
  c.getFillsHistory.mockResolvedValue(
    Array.from({ length: 100 }, (_, i) => ({
      instId: "BTC-USDT",
      billId: String(i),
      ts: time,
      fillSz: "1",
    })),
  );
  const data = await adapter.load({ ...options, historyDays: 365 });
  expect(c.getFillsHistory).toHaveBeenCalledTimes(2);
  expect(c.getFillsHistory.mock.calls[1][0]).toMatchObject({
    after: "99",
    begin: String(now - 90 * DAY),
  });
  expect(data.history.filter((r) => r.kind === "trade")).toHaveLength(100);
});
it("follows the Bitget fills cursor and keeps page one after a rejection", async () => {
  const { c, adapter } = bitget();
  const response = await c.getTradeFills();
  c.getTradeFills
    .mockReset()
    .mockResolvedValueOnce({
      ...response,
      data: { ...response.data, cursor: "next" },
    })
    .mockRejectedValue(rejected);
  const data = await adapter.load(options);
  expect(c.getTradeFills.mock.calls[1][0]).toMatchObject({ cursor: "next" });
  expect(data.history.filter((r) => r.kind === "trade")).toHaveLength(1);
  expect(JSON.stringify(data)).not.toContain("fixture-");
});
it("uses KuCoin page numbers for deposits and lastId for selected seven-day fills", async () => {
  const { c, adapter } = kucoin();
  c.getDeposits.mockResolvedValue(
    wrapped("200000", { currentPage: 1, totalPage: 3, items: [commonFunding] }),
  );
  c.getHFFilledOrders.mockResolvedValue(
    wrapped("200000", {
      items: Array(100).fill({ ...commonTrade, createdAt: now }),
      lastId: 123,
    }),
  );
  await adapter.load({ ...options, historyDays: 8, maxSymbols: 1 });
  expect(c.getDeposits.mock.calls[1][0].currentPage).toBe(2);
  expect(c.getHFFilledOrders).toHaveBeenCalledTimes(2);
  expect(c.getHFFilledOrders.mock.calls[1][0]).toMatchObject({
    symbol: "BTC-USDT",
    lastId: 123,
    startAt: now - 7 * DAY,
  });
});
it("follows Coinbase account and fill cursors independently", async () => {
  const { c, adapter } = coinbase();
  c.getAccounts.mockResolvedValueOnce({
    accounts: [],
    cursor: "wallet",
    has_next: true,
  });
  c.getFills.mockResolvedValueOnce({ fills: [], cursor: "activity" });
  const data = await adapter.load(options);
  expect(c.getAccounts.mock.calls[1][0].cursor).toBe("wallet");
  expect(c.getFills.mock.calls[1][0].cursor).toBe("activity");
  expect(data.history[0].amount).toBe("0.25");
});
it("uses Gate seconds and offsets for full funding pages", async () => {
  const { c, adapter } = gate();
  c.getDepositRecords.mockResolvedValue(
    Array(100).fill({ ...commonFunding, timestamp: String(now / 1000) }),
  );
  const data = await adapter.load(options);
  expect(c.getDepositRecords.mock.calls[1][0]).toMatchObject({
    from: (now - DAY) / 1000,
    to: now / 1000,
    offset: 100,
  });
  expect(data.warnings.join(" ")).toContain("page limit");
});
it("uses BitMart millisecond time bounds and separate funding streams", async () => {
  const { c, adapter } = bitmart();
  c.getSpotAccountTradesV4.mockResolvedValue(
    wrapped(1000, Array(100).fill({ ...commonTrade, createTime: now - 5 })),
  );
  await adapter.load(options);
  expect(c.getSpotAccountTradesV4.mock.calls[1][0].endTime).toBe(now - 5);
  expect(
    c.getDepositWithdrawHistoryV2.mock.calls.map((args) => args[0]),
  ).toEqual(
    ["deposit", "withdraw"].map((operation_type) => ({
      operation_type,
      startTime: now - DAY,
      endTime: now,
      N: 100,
    })),
  );
});
it("bounds HTX match windows and reads funding pages by ID", async () => {
  const { c, adapter } = htx();
  c.getDepositWithdrawHistory.mockResolvedValue({
    status: "ok",
    data: Array(50).fill({
      id: 9,
      "created-at": now,
      amount: 1,
      currency: "usdt",
      fee: 0,
    }),
  });
  await adapter.load({ ...options, historyDays: 3 });
  expect(c.getMatchResults).toHaveBeenCalledTimes(2);
  for (const [params] of c.getMatchResults.mock.calls)
    expect(params["end-time"] - params["start-time"]).toBeLessThan(2 * DAY);
  expect(c.getDepositWithdrawHistory.mock.calls[1][0]).toMatchObject({
    from: "9",
    direct: "next",
  });
});
it("rejects malformed addresses before any Hyperliquid read", () => {
  const { c } = hyperliquid();
  for (const invalid of [
    "",
    "0xabc",
    "0x" + "g".repeat(40),
    "0x" + "0".repeat(64),
  ])
    expect(() => new HyperliquidAdapter(c, invalid)).toThrow(
      "public wallet address",
    );
  expect(c.getSpotBalances).not.toHaveBeenCalled();
});
it("counts unified collateral once and sends only the public address for account reads", async () => {
  const { adapter, c } = hyperliquid();
  c.getUserAbstraction.mockResolvedValue("unifiedAccount");
  const data = await adapter.load(options);
  expect(aggregate([data], options).totalUsd).toBe("20");
  expect(c.getSpotBalances).toHaveBeenCalledWith({ user });
  expect(c.getPerpAccountSummary).not.toHaveBeenCalled();
  expect(c.getUserFillsByTime).toHaveBeenCalledWith({
    user,
    startTime: now - DAY,
    endTime: now,
  });
});
it("retains the inclusive Hyperliquid time boundary and stops on a repeated page", async () => {
  const { adapter, c } = hyperliquid();
  c.getUserFillsByTime.mockResolvedValue(
    Array(2000).fill({ tid: 1, coin: "@5", sz: "1", time: now - 1, side: "B" }),
  );
  const data = await adapter.load(options);
  expect(c.getUserFillsByTime.mock.calls[1][0].startTime).toBe(now - 1);
  expect(data.history.filter((r) => r.kind === "trade")).toHaveLength(1);
  expect(data.warnings.join(" ")).toContain("repeated cursor");
});

it("reports an HTX error when every spot balance query fails", async () => {
  const { c, adapter } = htx();
  c.getAccountBalance.mockRejectedValue(rejected);
  const data = await adapter.load(options);
  expect(data.status).toBe("error");
  expect(JSON.stringify(data)).not.toContain("fixture-");
});
it("keeps single-asset ledger changes distinct from deposits and omits address fields", async () => {
  const { c, adapter } = hyperliquid();
  c.getUserNonFundingLedgerUpdates.mockResolvedValue([
    {
      hash: "record",
      time: now,
      delta: {
        type: "spotTransfer",
        token: "BTC",
        amount: "2",
        destination: "fixture-recipient",
        user: "fixture-sender",
        fee: "0.1",
        feeToken: "USDC",
      },
    },
  ]);
  const data = await adapter.load(options);
  expect(data.history.find((r) => r.kind === "spotTransfer")).toMatchObject({
    asset: "BTC",
    amount: "2",
    feeAsset: "USDC",
  });
  expect(JSON.stringify(data.history)).not.toContain("fixture-");
});
