import { vi } from "vitest";
import type { LoadOptions } from "../src/core/types.js";
export const now = Date.parse("2026-12-25T12:00:00Z");
export const options: LoadOptions = {
  now,
  historyDays: 1,
  maxPages: 2,
  maxSymbols: 2,
  requestDelayMs: 0,
};
export const bybit = <T>(result: T, retCode = 0) => ({ retCode, result });
export const kraken = <T>(result: T, error: string[] = []) => ({
  error,
  result,
});
export function binanceMock() {
  return {
    getApiKeyPermissions: vi
      .fn()
      .mockResolvedValue({
        enableReading: true,
        enableWithdrawals: false,
        enableSpotAndMarginTrading: false,
      }),
    getAccountInformation: vi
      .fn()
      .mockResolvedValue({
        balances: [{ asset: "BTC", free: "0.1", locked: "0.2" }],
      }),
    getFundingAsset: vi
      .fn()
      .mockResolvedValue([
        {
          asset: "USDT",
          free: "10",
          locked: "2",
          freeze: "1",
          withdrawing: "3",
        },
      ]),
    getDepositHistory: vi
      .fn()
      .mockResolvedValue([
        {
          id: "d1",
          coin: "BTC",
          amount: "0.1",
          insertTime: now - 1000,
          status: 1,
        },
      ]),
    getWithdrawHistory: vi
      .fn()
      .mockResolvedValue([
        {
          id: "w1",
          coin: "USDT",
          amount: "2",
          applyTime: "2026-12-25 01:02:03",
          transactionFee: "0.1",
          status: 6,
        },
      ]),
    getExchangeInfo: vi
      .fn()
      .mockResolvedValue({
        symbols: [{ symbol: "BTCUSDT", baseAsset: "BTC", quoteAsset: "USDT" }],
      }),
    getSymbolPriceTicker: vi
      .fn()
      .mockResolvedValue([{ symbol: "BTCUSDT", price: "80000" }]),
    getAccountTradeList: vi
      .fn()
      .mockResolvedValue([
        {
          id: 1,
          symbol: "BTCUSDT",
          time: now - 2000,
          qty: "0.1",
          price: "80000",
          quoteQty: "8000",
          commission: "0.0001",
          commissionAsset: "BTC",
          isBuyer: true,
        },
      ]),
  };
}
export function bybitMock() {
  return {
    getQueryApiKey: vi
      .fn()
      .mockResolvedValue(
        bybit({
          readOnly: 1,
          permissions: { Spot: ["SpotTrade"], Wallet: [] },
          apiKey: "fixture-private-key-never-return",
          secret: "fixture-private-secret-never-return",
        }),
      ),
    getWalletBalance: vi
      .fn()
      .mockResolvedValue(
        bybit({
          list: [
            {
              coin: [
                {
                  coin: "ETH",
                  walletBalance: "1.2",
                  equity: "1.9",
                  usdValue: "9000",
                },
              ],
            },
          ],
        }),
      ),
    getAllCoinsBalance: vi
      .fn()
      .mockResolvedValue(
        bybit({ balance: [{ coin: "USDC", walletBalance: "20" }] }),
      ),
    getTickers: vi
      .fn()
      .mockResolvedValue(
        bybit({ list: [{ symbol: "ETHUSDT", lastPrice: "3000" }] }),
      ),
    getDepositRecords: vi
      .fn()
      .mockResolvedValue(
        bybit({
          rows: [
            {
              id: "d1",
              coin: "ETH",
              amount: "1",
              successAt: String(now - 1000),
              depositFee: "0.01",
              status: 3,
            },
          ],
          nextPageCursor: "",
        }),
      ),
    getWithdrawalRecords: vi
      .fn()
      .mockResolvedValue(
        bybit({
          rows: [
            {
              withdrawId: "w1",
              coin: "ETH",
              amount: "0.2",
              createTime: String(now - 2000),
              withdrawFee: "0.001",
              status: "success",
            },
          ],
          nextPageCursor: "",
        }),
      ),
    getExecutionList: vi
      .fn()
      .mockResolvedValue(
        bybit({
          list: [
            {
              execId: "t1",
              symbol: "ETHUSDT",
              execQty: "0.1",
              execPrice: "3000",
              execValue: "300",
              execTime: String(now - 3000),
              execFee: "0.3",
              feeCurrency: "USDT",
              side: "Buy",
            },
          ],
          nextPageCursor: "",
        }),
      ),
  };
}
export function krakenMock() {
  return {
    getApiKeyInfo: vi
      .fn()
      .mockResolvedValue(
        kraken({
          permissions: ["query-funds", "query-closed-trades", "query-ledger"],
          api_key: "fixture-private-key-never-return",
          iban: "fixture-private-iban-never-return",
        }),
      ),
    getAccountBalance: vi
      .fn()
      .mockResolvedValue(
        kraken({ XXBT: "0.2", "XETH.S": "1.5", ZUSD: "20", XXDG: "100" }),
      ),
    getAssetInfo: vi
      .fn()
      .mockResolvedValue(
        kraken({
          XXBT: { altname: "XBT" },
          XETH: { altname: "ETH" },
          ZUSD: { altname: "USD" },
          XXDG: { altname: "XDG" },
        }),
      ),
    getAssetPairs: vi
      .fn()
      .mockResolvedValue(
        kraken({
          XXBTZUSD: {
            altname: "XBTUSD",
            base: "XXBT",
            quote: "ZUSD",
            wsname: "XBT/USD",
          },
        }),
      ),
    getTicker: vi
      .fn()
      .mockResolvedValue(kraken({ XXBTZUSD: { c: ["80000", "1"] } })),
    getLedgersInfo: vi
      .fn()
      .mockResolvedValue(
        kraken({
          ledger: {
            l1: {
              refid: "d1",
              time: (now - 1000) / 1000,
              type: "deposit",
              asset: "XXBT",
              amount: "0.1",
              fee: "0",
              balance: "0.2",
            },
            l2: {
              refid: "w1",
              time: (now - 2000) / 1000,
              type: "withdrawal",
              asset: "ZUSD",
              amount: "-1",
              fee: "0.01",
              balance: "20",
            },
          },
          cursor: { next: null },
        }),
      ),
    getTradesHistory: vi
      .fn()
      .mockResolvedValue(
        kraken({
          trades: {
            t1: {
              pair: "XXBTZUSD",
              time: (now - 3000) / 1000,
              type: "buy",
              price: "80000",
              cost: "800",
              fee: "1",
              vol: "0.01",
            },
          },
          cursor: { next: null },
        }),
      ),
    getDepositsStatus: vi
      .fn()
      .mockResolvedValue(
        kraken({}, ["Permission denied fixture-private-key-never-return"]),
      ),
    getWithdrawalsStatus: vi
      .fn()
      .mockRejectedValue(
        new Error("Permission denied fixture-private-key-never-return"),
      ),
  };
}
