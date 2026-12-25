import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

it("permits only direct SDK reads from the exchange-specific allowlist", async () => {
  const root = await mkdtemp(join(tmpdir(), "portfolio-source-"));
  const dir = join(root, "src/exchanges");
  const script = resolve("scripts/check-read-only.mjs");
  try {
    await mkdir(dir, { recursive: true });
    const check = async (body: string) => {
      await writeFile(
        join(dir, "coinbase.ts"),
        "class Adapter { load() { const c = this.client; " + body + " } }",
      );
      return spawnSync(process.execPath, [script], { cwd: root }).status;
    };
    expect(await check("c.getAccounts();")).toBe(0);
    for (const body of [
      "c.getSpotWalletBalanceV1();",
      'c["getAccounts"]();',
      'this["client"].getAccounts();',
      "const alias = this.client; alias.getAccounts();",
      "const f = c.getAccounts; f();",
    ])
      expect(await check(body), body).not.toBe(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
