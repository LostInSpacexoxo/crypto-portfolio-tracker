import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { get } from "node:http";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/http.js";
import { exchangeIds, type ExchangeData } from "../src/core/types.js";
import { examplePortfolio } from "../src/demo.js";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});
async function start() {
  const dir = await mkdtemp(join(tmpdir(), "portfolio-test-"));
  await writeFile(
    join(dir, "index.html"),
    "<!doctype html><title>Fixture</title>",
  );
  const hosts = new Set<string>();
  const server = createApp(async () => examplePortfolio(), dir, hosts);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  hosts.add(host);
  cleanups.push(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve())),
    );
    await rm(dir, { recursive: true });
  });
  return `http://${host}`;
}
describe("local HTTP API", () => {
  it("serves UI, labelled demo portfolio and paginated history", async () => {
    const base = await start();
    const page = await fetch(base);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Fixture");
    const snapshot = await fetch(`${base}/api/portfolio`);
    expect(snapshot.headers.get("cache-control")).toBe("no-store");
    const p = await snapshot.json();
    expect(p.example).toBe(true);
    expect(p.exchanges.map((e: ExchangeData) => e.id)).toEqual(exchangeIds);
    for (const e of p.exchanges as ExchangeData[]) {
      expect(e.balances.length).toBeGreaterThan(0);
      expect(e.history.length).toBeGreaterThan(0);
    }
    const history = await (await fetch(`${base}/api/history?page=1`)).json();
    expect(history.items.length).toBe(36);
    expect(history.total).toBe(36);
    const beyond = await (await fetch(`${base}/api/history?page=2`)).json();
    expect(beyond.items).toEqual([]);
  });
  it("only serves GET/HEAD and local-origin reads", async () => {
    const base = await start();
    expect(
      (await fetch(`${base}/api/portfolio`, { method: "POST" })).status,
    ).toBe(405);
    expect(
      (
        await fetch(`${base}/api/portfolio`, {
          headers: { origin: "https://example.invalid" },
        })
      ).status,
    ).toBe(403);
    const hostStatus = await new Promise<number | undefined>(
      (resolve, reject) =>
        get(
          `${base}/api/portfolio`,
          { headers: { host: "example.invalid" } },
          (response) => {
            response.resume();
            resolve(response.statusCode);
          },
        ).on("error", reject),
    );
    expect(hostStatus).toBe(403);
    expect((await fetch(`${base}/.env`)).status).toBe(404);
    expect(
      (await fetch(`${base}/api/portfolio`)).headers.get(
        "content-security-policy",
      ),
    ).toContain("frame-ancestors 'none'");
  });
});
