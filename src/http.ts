import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import type { Portfolio } from "./core/types.js";
export function createApp(
  getPortfolio: () => Promise<Portfolio>,
  directory: string,
  allowedHosts: Set<string>,
) {
  const root = resolve(directory);
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'",
    );
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      const host = req.headers.host ?? "";
      if (
        !allowedHosts.has(host) ||
        req.headers["sec-fetch-site"] === "cross-site" ||
        (req.headers.origin && req.headers.origin !== `http://${host}`)
      ) {
        send(403, { error: "Local origin required." });
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        send(405, { error: "Read-only service." });
        return;
      }
      const url = new URL(req.url ?? "/", `http://${host}`);
      if (
        url.pathname === "/api/portfolio" ||
        url.pathname === "/api/history"
      ) {
        const portfolio = await getPortfolio();
        if (url.pathname === "/api/portfolio") send(200, portfolio);
        else {
          const page = Math.max(
            1,
            Math.min(
              10000,
              Math.trunc(Number(url.searchParams.get("page")) || 1),
            ),
          );
          const pageSize = 50;
          send(200, {
            page,
            pageSize,
            total: portfolio.history.length,
            historyDays: portfolio.historyDays,
            items: portfolio.history.slice(
              (page - 1) * pageSize,
              page * pageSize,
            ),
            warnings: portfolio.exchanges.map((e) => ({
              id: e.id,
              warnings: e.warnings,
              error: e.error,
            })),
          });
        }
        return;
      }
      const file = resolve(
        root,
        "." +
          decodeURIComponent(
            url.pathname === "/" ? "/index.html" : url.pathname,
          ),
      );
      if (!file.startsWith(root + sep)) {
        send(404, { error: "Not found." });
        return;
      }
      const mime: Record<string, string> = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
        ".ico": "image/x-icon",
      };
      if (!mime[extname(file)]) {
        send(404, { error: "Not found." });
        return;
      }
      let body: Buffer;
      try {
        body = await readFile(file);
      } catch {
        send(404, { error: "Not found. Run npm run build first." });
        return;
      }
      res.writeHead(200, { "Content-Type": mime[extname(file)] });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      send(500, {
        error:
          "Unable to load the portfolio. Check local configuration and try again.",
      });
    }
  });
}
export function cachedLoader(
  load: () => Promise<Portfolio>,
  ttl = 60_000,
): () => Promise<Portfolio> {
  let cache: Portfolio | undefined,
    completedAt = 0,
    pending: Promise<Portfolio> | undefined;
  return () => {
    if (cache && Date.now() - completedAt < ttl) return Promise.resolve(cache);
    if (!pending)
      pending = load()
        .then((result) => {
          cache = result;
          completedAt = Date.now();
          return result;
        })
        .finally(() => {
          pending = undefined;
        });
    return pending;
  };
}
