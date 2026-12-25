import { readdir, readFile } from "node:fs/promises";
import ts from "typescript";
const forbidden =
  /\b(?:submitNewOrder|submitOrder|submitOrderBatch|createOrder|placeOrder|cancelOrder|cancelAllOrders|amendOrder|modifyOrder|withdraw|withdrawFunds|submitWithdrawal|submitWithdraw|cancelWithdrawal|cancelWithdraw|transfer|submitTransfer|createInternalTransfer|createUniversalTransfer|universalTransfer|submitTransferToFutures|submitAccountTransfer|stake|unstake)\s*\(/i;
const allowed = new Set([
  "getApiKeyPermissions",
  "getAccountInformation",
  "getFundingAsset",
  "getDepositHistory",
  "getWithdrawHistory",
  "getAccountTradeList",
  "getExchangeInfo",
  "getSymbolPriceTicker",
  "getQueryApiKey",
  "getWalletBalance",
  "getAllCoinsBalance",
  "getDepositRecords",
  "getWithdrawalRecords",
  "getExecutionList",
  "getTickers",
  "getApiKeyInfo",
  "getAccountBalance",
  "getAssetInfo",
  "getAssetPairs",
  "getTicker",
  "getLedgersInfo",
  "getTradesHistory",
  "getDepositsStatus",
  "getWithdrawalsStatus",
]);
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
    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        const expression = node.expression;
        if (
          ts.isPropertyAccessExpression(expression) &&
          ["c", "this.client"].includes(
            expression.expression.getText(source),
          ) &&
          !allowed.has(expression.name.text)
        )
          throw new Error(`Non-allowlisted SDK method in ${path}`);
        if (
          ts.isElementAccessExpression(expression) &&
          ["c", "this.client"].includes(expression.expression.getText(source))
        )
          throw new Error(`Computed SDK method in ${path}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}
await walk("src");
console.log("Read-only source check passed.");
