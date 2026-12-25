import { expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
it("demo inspection accepts relative files and rejects credential markers, key fields and external assets", async () => {
  const dir = await mkdtemp(join(tmpdir(), "demo-check-"));
  try {
    await writeFile(join(dir, "app.js"), 'document.title = "Example data";');
    const run = () =>
      spawnSync(process.execPath, ["scripts/check-demo.mjs", dir], {
        encoding: "utf8",
      });
    await writeFile(
      join(dir, "index.html"),
      '<script src="./app.js"></script>',
    );
    expect(run().status).toBe(0);
    for (const invalid of [
      '<input type="text">',
      '<script src="/app.js"></script>',
      '<script src="https://example.invalid/app.js"></script>',
      "KRAKEN_API_SECRET",
      "https://api.binance.com",
      "https://api.bybit.com",
      "https://api.kraken.com",
      "A".repeat(64),
    ]) {
      await writeFile(join(dir, "index.html"), invalid);
      expect(run().status, invalid).not.toBe(0);
    }
  } finally {
    await rm(dir, { recursive: true });
  }
});
