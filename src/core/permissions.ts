import type { Permission } from "./types.js";
const result = (blocked: boolean, warnings: string[] = []): Permission => ({
  status: blocked ? "blocked" : "verified",
  warnings,
});
export function binancePermissions(p: Record<string, unknown>): Permission {
  if (typeof p.enableReading !== "boolean")
    throw new Error("Missing permission data");
  const writes = [
    "enableWithdrawals",
    "enableInternalTransfer",
    "enableMargin",
    "enableFutures",
    "permitsUniversalTransfer",
    "enableVanillaOptions",
    "enableSpotAndMarginTrading",
    "enableFixApiTrade",
    "enablePortfolioMarginTrading",
  ];
  return result(
    writes.some((key) => p[key] === true),
    p.enableReading ? [] : ["Reading is disabled on this key."],
  );
}
export function bybitPermissions(p: {
  readOnly: number;
  permissions: object;
}): Permission {
  if (![0, 1].includes(p.readOnly) || !p.permissions)
    throw new Error("Missing permission data");
  const wallet = (p.permissions as { Wallet?: string[] }).Wallet ?? [];
  return result(
    p.readOnly !== 1 || wallet.some((v) => /withdraw|transfer/i.test(v)),
  );
}
export function krakenPermissions(p: { permissions: string[] }): Permission {
  if (!Array.isArray(p.permissions)) throw new Error("Missing permission data");
  // "query-closed-trades" is read-only despite containing "close".
  const writes = p.permissions.filter(
    (v) =>
      !v.startsWith("query-") &&
      /modify|create|cancel|close|withdraw|transfer|earn|stake/i.test(v),
  );
  const unknown = p.permissions.filter(
    (v) => !v.startsWith("query-") && !writes.includes(v),
  );
  return result(
    writes.length > 0,
    unknown.length
      ? [
          `Key has ${unknown.length} unrecognised non-query permission(s). Review them in Kraken; only query permissions are recommended.`,
        ]
      : [],
  );
}
