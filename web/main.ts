import "./style.css";
import type { Portfolio } from "../src/core/types.js";
import { examplePortfolio } from "../src/demo.js";
import { Decimal } from "decimal.js";
declare const __DEMO__: boolean;
const app = document.querySelector<HTMLDivElement>("#app")!;
const escape = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const money = (s: string | null) =>
  s === null
    ? "Unpriced"
    : "$" + new Decimal(s).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const displayNames: Record<string, string> = {
  okx: "OKX",
  kucoin: "KuCoin",
  gate: "Gate.io",
  bitmart: "BitMart",
  htx: "HTX",
};
const name = (s: string) =>
  escape(displayNames[s] ?? s.charAt(0).toUpperCase() + s.slice(1));
let portfolio: Portfolio;
let page = 1;
let filter = "all";
const pageSize = 20;
const notices = (items: string[]) =>
  items.map((v) => `<p class="notice">${escape(v)}</p>`).join("");
function render() {
  const p = portfolio;
  const unconfigured = p.exchanges.filter((e) => e.status === "not-configured");
  const history = p.history.filter(
    (t) => filter === "all" || t.exchange === filter,
  );
  const pages = Math.max(1, Math.ceil(history.length / pageSize));
  page = Math.min(page, pages);
  const shown = history.slice((page - 1) * pageSize, page * pageSize);
  app.innerHTML = `
    ${p.example ? '<aside class="example-banner"><strong>Example data</strong><span>Invented holdings and prices. No exchange accounts are connected.</span></aside>' : ""}
    <header><a class="brand" href="./"><span class="brand-icon" aria-hidden="true">◒</span> crypto-portfolio-tracker</a><span class="read-only">READ ONLY</span></header>
    <main>
      <section class="heading"><div><p class="eyebrow">YOUR HOLDINGS, TOGETHER</p><h1>Portfolio overview</h1><p class="muted">A snapshot across your exchanges. Nothing to trade here.</p></div><button id="refresh">${p.example ? "Reset example" : "Refresh snapshot"}</button></section>
      <section class="summary" aria-label="Portfolio summary">
        <div class="total"><p class="eyebrow">PRICED HOLDINGS · USD ESTIMATE</p><p class="total-number">${money(p.totalUsd)}</p><p>${p.holdings.length} assets <span class="dot">·</span> ${p.holdings.filter((h) => h.valueUsd === null).length} unpriced <span class="dot">·</span> ${p.exchanges.filter((e) => e.status === "ok").length} exchanges returned</p><small>Snapshot: ${escape(new Date(p.updatedAt).toLocaleString())}</small></div>
        <div class="allocation"><h2>Allocation <small>of priced value</small></h2><div class="allocation-bar" aria-hidden="true">${p.holdings
          .filter((h) => Number(h.allocation) > 0)
          .map(
            (h, i) =>
              `<span class="color-${i % 6}" style="width:${Math.max(0, Math.min(100, Number(h.allocation)))}%"></span>`,
          )
          .join("")}</div><div class="allocation-legend">${p.holdings
          .filter((h) => Number(h.allocation) > 0)
          .map(
            (h, i) =>
              `<span><i class="color-${i % 6}"></i>${escape(h.asset)} <strong>${Number(h.allocation).toFixed(1)}%</strong></span>`,
          )
          .join("")}</div></div>
      </section>
      <div class="valuation-note">${notices(p.warnings)}</div>
      <section aria-labelledby="exchanges-heading"><div class="section-title"><h2 id="exchanges-heading">Exchanges</h2><span>Accounts & connection status</span></div><div class="exchange-grid">${p.exchanges
        .filter((e) => e.status !== "not-configured")
        .map(
          (e) => `
        <article class="exchange ${e.status === "blocked" || e.status === "error" ? "failed" : ""}"><div class="exchange-title"><h3>${name(e.id)}</h3><span class="badge ${e.status}">${escape(e.status.replace("-", " "))}</span></div><p class="exchange-total">${e.status === "blocked" || (e.status === "error" && !e.balances.length) ? "Unavailable" : money(p.exchangeTotals[e.id] ?? "0")}</p><p class="permission ${e.permission.status}">Permissions: ${escape(e.permission.status)}</p>${e.error ? `<p class="error" role="alert">${escape(e.error)}</p>` : ""}${notices(e.permission.warnings)}<details><summary>Coverage & notices (${e.warnings.length})</summary>${notices(e.warnings)}</details></article>`,
        )
        .join(
          "",
        )}</div>${unconfigured.length ? `<details class="unconfigured"><summary>Not configured (${unconfigured.length})</summary><ul>${unconfigured.map((e) => `<li><strong>${name(e.id)}</strong>${notices(e.warnings)}</li>`).join("")}</ul></details>` : ""}</section>
      <section aria-labelledby="assets-heading"><div class="section-title"><h2 id="assets-heading">Assets</h2><span>Combined across accounts</span></div><div class="table-wrap"><table class="assets-table"><thead><tr><th>Asset</th><th class="numeric">Quantity</th><th class="numeric">Price · USD</th><th class="numeric">Value · USD</th><th class="numeric">Allocation</th></tr></thead><tbody>${p.holdings.map((h) => `<tr><th>${escape(h.asset)}</th><td class="numeric" data-label="Quantity">${escape(h.amount)}</td><td class="numeric" data-label="Price · USD" title="${escape(h.priceSource ?? "No price available")}">${money(h.priceUsd)}</td><td class="numeric" data-label="Value · USD">${money(h.valueUsd)}</td><td class="numeric" data-label="Allocation">${h.valueUsd === null ? "—" : Number(h.allocation).toFixed(1) + "%"}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">No holdings returned. Configure read-only keys in the local .env file, then restart the server.</td></tr>'}</tbody></table></div>
      <details class="account-details"><summary>Balances by exchange and account</summary><div class="table-wrap"><table class="balances-table"><thead><tr><th>Exchange</th><th>Account</th><th>Asset</th><th class="numeric">Quantity</th><th class="numeric">Value · USD</th></tr></thead><tbody>${p.balances.map((b) => `<tr><td data-label="Exchange">${name(b.exchange)}</td><td data-label="Account">${escape(b.account)}</td><th data-label="Asset">${escape(b.asset)}</th><td class="numeric" data-label="Quantity">${escape(b.amount)}</td><td class="numeric" data-label="Value · USD">${money(b.valueUsd)}</td></tr>`).join("")}</tbody></table></div></details>
      <details class="account-details"><summary>Price sources and assumptions</summary>${p.holdings.map((h) => `<p class="notice"><strong>${escape(h.asset)}</strong>: ${escape(h.priceSource ?? "No public price path; excluded from totals.")}</p>`).join("")}</details></section>
      <section aria-labelledby="history-heading"><div class="section-title"><div><h2 id="history-heading">Transaction history</h2><p class="muted">Up to ${p.historyDays} days. API, symbol and page limits apply. See each exchange’s notices.</p></div><label>Exchange <select id="exchange-filter"><option value="all">All exchanges</option>${p.exchanges.map((e) => `<option value="${e.id}" ${filter === e.id ? "selected" : ""}>${name(e.id)}</option>`).join("")}</select></label></div>
      <p class="history-note">Ledger rows and trades can describe the same event. Amounts preserve the source sign; withdrawal status records may be positive. Fees are separate. This is not a cash-flow total.</p>
      <div class="table-wrap"><table class="history-table"><thead><tr><th>Date</th><th>Exchange / source</th><th>Activity</th><th>Asset / pair</th><th class="numeric">Quantity</th><th class="numeric">Fee</th><th>Status</th></tr></thead><tbody>${shown.map((t) => `<tr><td class="date" data-label="Date">${escape(new Date(t.time).toLocaleString())}</td><td data-label="Exchange">${name(t.exchange)}<small>${escape(t.account)} · ${escape(t.source)}</small></td><td data-label="Activity">${escape(t.kind)}${t.side ? ` <small>${escape(t.side)}</small>` : ""}</td><th data-label="Asset / pair">${escape(t.pair ?? t.asset)}</th><td class="numeric" data-label="Quantity">${escape(t.amount)}${t.price ? `<small>at ${escape(t.price)}</small>` : ""}</td><td class="numeric" data-label="Fee">${t.fee ? `${escape(t.fee)} ${escape(t.feeAsset ?? "")}` : "—"}</td><td data-label="Status">${escape(t.status ?? "—")}</td></tr>`).join("") || '<tr><td colspan="7" class="empty">No history returned for this view. This does not confirm that no activity occurred.</td></tr>'}</tbody></table></div>
      <div class="pagination"><span>${history.length} returned records · Page ${page} of ${pages}</span><div><button id="previous" ${page <= 1 ? "disabled" : ""}>Previous</button><button id="next" ${page >= pages ? "disabled" : ""}>Next</button></div></div></section>
      <footer><span>Local by design. Read-only by scope.</span><span>Not financial advice.</span></footer>
    </main>`;
  document.querySelector("#refresh")!.addEventListener("click", () => {
    page = 1;
    filter = "all";
    void load();
  });
  document
    .querySelector("#exchange-filter")!
    .addEventListener("change", (event) => {
      filter = (event.target as HTMLSelectElement).value;
      page = 1;
      render();
    });
  document.querySelector("#previous")!.addEventListener("click", () => {
    page--;
    render();
  });
  document.querySelector("#next")!.addEventListener("click", () => {
    page++;
    render();
  });
}
async function load() {
  const refresh = document.querySelector<HTMLButtonElement>("#refresh");
  if (refresh) {
    refresh.disabled = true;
    refresh.textContent = "Loading snapshot…";
  }
  try {
    if (__DEMO__) portfolio = examplePortfolio();
    else {
      const response = await fetch("./api/portfolio", { cache: "no-store" });
      if (!response.ok) throw new Error("Request failed");
      portfolio = (await response.json()) as Portfolio;
    }
    render();
  } catch {
    app.innerHTML =
      '<main><h1>Portfolio unavailable</h1><p>The local server could not return a snapshot. Check that it is running and try again.</p><button id="retry">Try again</button></main>';
    document
      .querySelector("#retry")!
      .addEventListener("click", () => void load());
  }
}
void load();
