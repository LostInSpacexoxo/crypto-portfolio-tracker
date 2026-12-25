import { readdir, readFile } from "node:fs/promises";
import ts from "typescript";
const forbidden =
  /\b(?:submitNewOrder|submitOrder|submitOrderBatch|createOrder|placeOrder|cancelOrder|cancelAllOrders|amendOrder|modifyOrder|withdraw|withdrawFunds|submitWithdrawal|submitWithdraw|cancelWithdrawal|cancelWithdraw|transfer|submitTransfer|createInternalTransfer|createUniversalTransfer|universalTransfer|submitTransferToFutures|submitAccountTransfer|stake|unstake)\s*\(/i;
const methods = {
  binance: [
    "getApiKeyPermissions",
    "getAccountInformation",
    "getFundingAsset",
    "getExchangeInfo",
    "getSymbolPriceTicker",
    "getDepositHistory",
    "getWithdrawHistory",
    "getAccountTradeList",
  ],
  bitget: [
    "getAccountInfo",
    "getBalances",
    "getFundingAssets",
    "getTickers",
    "getTradeFills",
    "getDepositRecords",
    "getWithdrawRecords",
  ],
  bitmart: [
    "getAccountInfoV1",
    "getSpotWalletBalanceV1",
    "getSpotTickersV3",
    "getSpotAccountTradesV4",
    "getDepositWithdrawHistoryV2",
  ],
  bybit: [
    "getQueryApiKey",
    "getWalletBalance",
    "getAllCoinsBalance",
    "getTickers",
    "getDepositRecords",
    "getWithdrawalRecords",
    "getExecutionList",
  ],
  coinbase: [
    "getApiKeyPermissions",
    "getAccounts",
    "getPublicProducts",
    "getFills",
  ],
  gate: [
    "getAccountMainKeys",
    "getSpotAccounts",
    "getSpotTicker",
    "getSpotTradingHistory",
    "getDepositRecords",
    "getWithdrawalRecords",
  ],
  htx: [
    "getUserUid",
    "getSubUserApiKey",
    "getAccounts",
    "getAccountBalance",
    "getTickers",
    "getMatchResults",
    "getDepositWithdrawHistory",
  ],
  hyperliquid: [
    "getSpotBalances",
    "getUserAbstraction",
    "getPerpAccountSummary",
    "getSpotMetadata",
    "getAllMids",
    "getUserFillsByTime",
    "getUserNonFundingLedgerUpdates",
  ],
  kraken: [
    "getApiKeyInfo",
    "getAssetInfo",
    "getAccountBalance",
    "getAssetPairs",
    "getTicker",
    "getLedgersInfo",
    "getTradesHistory",
    "getDepositsStatus",
    "getWithdrawalsStatus",
  ],
  kucoin: [
    "getApikeyInfo",
    "getBalances",
    "getTickers",
    "getDeposits",
    "getWithdrawals",
    "getHFFilledOrders",
  ],
  okx: [
    "getAccountConfiguration",
    "getBalance",
    "getBalances",
    "getTickers",
    "getFillsHistory",
    "getDepositHistory",
    "getWithdrawalHistory",
  ],
};
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!path.endsWith(".ts")) continue;
    const text = await readFile(path, "utf8");
    if (forbidden.test(text)) throw new Error(`Write method found in ${path}`);
    if (!path.startsWith("src/exchanges/")) continue;
    const source = ts.createSourceFile(
      path,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const allowed = methods[entry.name.slice(0, -3)] ?? [];
    const visit = (node) => {
      const parent = node.parent;
      const isReceiver =
        parent &&
        ts.isPropertyAccessExpression(parent) &&
        parent.expression === node;
      if (
        ts.isIdentifier(node) &&
        node.text === "c" &&
        !(ts.isPropertyAccessExpression(parent) && parent.name === node) &&
        !isReceiver &&
        !(
          ts.isVariableDeclaration(parent) &&
          parent.name === node &&
          parent.initializer?.getText(source) === "this.client"
        )
      )
        throw new Error(`SDK client must be called directly in ${path}`);
      if (
        ts.isPropertyAccessExpression(node) &&
        node.getText(source) === "this.client" &&
        !isReceiver &&
        !(
          ts.isVariableDeclaration(parent) &&
          parent.name.getText(source) === "c"
        )
      )
        throw new Error(`Unexpected SDK client alias in ${path}`);
      if (
        ts.isElementAccessExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ThisKeyword
      )
        throw new Error(`Computed adapter access in ${path}`);
      if (
        ts.isElementAccessExpression(node) ||
        ts.isPropertyAccessExpression(node)
      ) {
        const receiver = node.expression.getText(source);
        if (["c", "client", "this.client"].includes(receiver)) {
          if (ts.isElementAccessExpression(node))
            throw new Error(`Computed SDK access in ${path}`);
          if (
            !allowed.includes(node.name.text) ||
            !ts.isCallExpression(node.parent) ||
            node.parent.expression !== node
          )
            throw new Error(`Non-allowlisted SDK access in ${path}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}
await walk("src");
console.log("Read-only source check passed.");
