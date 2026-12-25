import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, dirname } from "node:path";
const root = resolve(process.argv[2] ?? "dist-demo");
let htmlCount = 0;
const requiredExchanges = new Set([
  "binance",
  "bybit",
  "kraken",
  "okx",
  "bitget",
  "kucoin",
  "coinbase",
  "gate",
  "bitmart",
  "htx",
  "hyperliquid",
]);
const exchangeHost =
  /(?:^|[^a-z0-9])(?:[a-z0-9-]+\.)*(?:(?:binance|bybit|kraken|okx|okcoin|bitget|kucoin|coinbase|gate|gateio|gateapi|bitmart|htx|huobi|hbdm|btcgateway|hyperliquid|hyperliquid-testnet)\.(?:com|us|eu|net|io|ws|pro|xyz)|binance\.vision)\b/i;
const credentialField =
  /_API_(?:SECRET|KEY|PASSPHRASE|MEMO)|COINBASE_(?:KEY_NAME|PRIVATE_KEY)|HYPERLIQUID_ADDRESS|BEGIN [\w ]*PRIVATE KEY/i;
async function asset(url, file) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(url))
    throw new Error(`Non-relative asset URL in ${file}`);
  const target = resolve(dirname(file), url.split(/[?#]/)[0]);
  if (!target.startsWith(root + "/"))
    throw new Error(`Asset escapes demo directory: ${file}`);
  await stat(target);
}
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      await walk(file);
      continue;
    }
    if (/\.map$|\.env/.test(file))
      throw new Error("Unexpected sensitive artifact");
    const text = await readFile(file, "utf8");
    if (/\b(?=[A-Za-z0-9+/_-]*[A-Za-z])[A-Za-z0-9+/_-]{64,}\b/.test(text))
      throw new Error(`Secret-looking token in ${file}`);
    if (/<input\b/i.test(text))
      throw new Error("Key input fields are forbidden in demo");
    if (
      exchangeHost.test(text.replace(/(["'])Gate\.io\1/g, '""')) ||
      credentialField.test(text) ||
      /(?:api[_-]?key|api[_-]?secret|signature)\s*[=:]\s*["'][A-Za-z0-9+/_=-]{16,}/i.test(
        text,
      )
    )
      throw new Error(`Sensitive or exchange content in ${file}`);
    if (
      /fetch\s*\(\s*["'`](?:https?:|\/\/)|["'`](?:\.\/|\/)?api\/(?:portfolio|history)\b/i.test(
        text,
      )
    )
      throw new Error("Remote request in demo");
    if (file.endsWith(".html")) {
      htmlCount++;
      for (const match of text.matchAll(
        /<(?:script|link|img|source)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi,
      ))
        await asset(match[1], file);
    }
    if (file.endsWith(".css"))
      for (const match of text.matchAll(/url\(\s*["']?([^\s"')]+)["']?\s*\)/gi))
        await asset(match[1], file);
    if (file.endsWith(".js")) {
      for (const id of requiredExchanges)
        if (text.includes(JSON.stringify(id)) || text.includes("'" + id + "'"))
          requiredExchanges.delete(id);
      for (const match of text.matchAll(
        /(?:from\s*|import\s*\(?)\s*["']([^"']+)["']/g,
      ))
        await asset(match[1], file);
    }
  }
}
await walk(root);
if (requiredExchanges.size)
  throw new Error(
    "Missing demo exchanges: " + [...requiredExchanges].join(", "),
  );
if (!htmlCount) throw new Error("Demo HTML missing");
console.log(
  "Demo check passed: all eleven exchanges, relative assets, no key fields or exchange endpoints.",
);
