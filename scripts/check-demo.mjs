import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, dirname } from "node:path";
const root = resolve(process.argv[2] ?? "dist-demo");
let htmlCount = 0;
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
      /(?:api[\w.-]*\.)?(?:binance|bybit|kraken)\.(?:com|us|eu|net)|_API_(?:SECRET|KEY)|BEGIN [\w ]*PRIVATE KEY|(?:api[_-]?key|api[_-]?secret|signature)\s*[=:]\s*["'][A-Za-z0-9+/_=-]{16,}/i.test(
        text,
      )
    )
      throw new Error(`Sensitive or exchange content in ${file}`);
    if (
      /fetch\s*\(\s*["'`](?:https?:|\/\/)|https?:\/\/[^\s"'`]*(?:binance|bybit|kraken)/i.test(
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
    if (file.endsWith(".js"))
      for (const match of text.matchAll(
        /(?:from\s*|import\s*\(?)\s*["']([^"']+)["']/g,
      ))
        await asset(match[1], file);
  }
}
await walk(root);
if (!htmlCount) throw new Error("Demo HTML missing");
console.log(
  "Demo check passed: relative assets, no key fields or exchange endpoints.",
);
