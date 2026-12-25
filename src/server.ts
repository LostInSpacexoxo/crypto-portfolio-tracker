import { fileURLToPath } from "node:url";
import { readConfig } from "./config.js";
import { createApp, cachedLoader } from "./http.js";
import { examplePortfolio } from "./demo.js";
import { loadPortfolio } from "./core/portfolio.js";
import type { Portfolio } from "./core/types.js";
const root = fileURLToPath(new URL("../", import.meta.url));
async function main() {
  const config = readConfig(root);
  // SDK trace modes print signed request data and must never be enabled here.
  delete process.env.BYBITTRACE;
  delete process.env.KRAKENTRACE;
  let load: () => Promise<Portfolio>;
  if (config.demo) load = async () => examplePortfolio();
  else {
    const { configuredAdapters } = await import("./exchanges/registry.js");
    const { adapters, unavailable } = configuredAdapters(config.local);
    load = cachedLoader(() =>
      loadPortfolio(
        adapters,
        {
          now: Date.now(),
          historyDays: config.historyDays,
          maxPages: config.maxPages,
          maxSymbols: config.maxSymbols,
        },
        unavailable,
      ),
    );
  }
  const hosts = new Set([`${config.host}:${config.port}`]);
  if (["127.0.0.1", "localhost", "0.0.0.0", "::"].includes(config.host)) {
    hosts.add(`127.0.0.1:${config.port}`);
    hosts.add(`localhost:${config.port}`);
    hosts.add(`[::1]:${config.port}`);
  }
  const server = createApp(
    load,
    fileURLToPath(new URL("../dist/", import.meta.url)),
    hosts,
  );
  server.on("error", () => {
    console.error("Server could not listen. Check HOST and PORT.");
    process.exitCode = 1;
  });
  server.listen(config.port, config.host, () =>
    console.log(
      `crypto-portfolio-tracker listening on port ${config.port}${config.demo ? " (Example data)" : ""}.`,
    ),
  );
}
main().catch(() => {
  console.error("Startup failed. Check the local configuration.");
  process.exitCode = 1;
});
