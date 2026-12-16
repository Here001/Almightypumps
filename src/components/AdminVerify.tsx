"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, naira } from "./api";

const naira_ = naira;

type FsPreview = { app: string; product: string; error: boolean; countries: { label: string; rate: number; costUsd: number; priceKobo: number }[] };
type Overview = {
  config: { markupBps: number; enabled: boolean; syncedAt: string | null; fivesim: { enabled: boolean; minRate: number; markupBps: number; routes: Record<string, string> } };
  fivesim: { configured: boolean; balance: { usd: number | null; error: string | null }; preview: FsPreview[]; bySupplier: { provider: string; completed: number; refunded: number }[] };
  configured: boolean;
  balance: { usd: number | null; error: string | null };
  usdRateKobo: number;
  stats: { completed: number; refunded: number; pending: number; revenueKobo: number; costKobo: number };
  recent: { id: string; service: string; status: string; priceKobo: number; costMilli: number; createdAt: string; email: string; provider: string; country: string | null }[];
  services: { name: string; label: string; hidden: boolean; costMilli: number | null; costKobo: number | null; markupPriceKobo: number | null; fixedPriceKobo: number | null; priceKobo: number | null }[];
};
type Msg = { ok: boolean; text: string } | null;

export function AdminVerify() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [markup, setMarkup] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [onlyHidden, setOnlyHidden] = useState(false);
  const [onlyFixed, setOnlyFixed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [fs, setFs] = useState({ minRate: "", markup: "", apps: "" });

  const load = useCallback(async () => {
    try {
      const d = await api<Overview>("/api/admin/verify");
      setData(d);
      setMarkup(String(d.config.markupBps / 100));
      const f = d.config.fivesim;
      setFs({ minRate: String(f.minRate), markup: String(f.markupBps / 100), apps: Object.entries(f.routes).map(([a, b]) => (a === b ? a : `${a}=${b}`)).join("\n") });
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(body: unknown, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/verify", body);
      setMsg({ ok: true, text: ok });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const services = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.services ?? []).filter((x) => (!onlyHidden || x.hidden) && (!onlyFixed || x.fixedPriceKobo) && (!s || x.name.toLowerCase().includes(s) || x.label.toLowerCase().includes(s)));
  }, [data, q, onlyHidden, onlyFixed]);

  async function savePrice(name: string, label: string, naira: number | null) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ belowCost: boolean; costKobo: number | null }>("/api/admin/verify", { action: "price", name, naira });
      setMsg(naira === null
        ? { ok: true, text: `${label} is back on the ${markup}% markup.` }
        : r.belowCost
          ? { ok: false, text: `Saved, but ₦${naira.toLocaleString("en-NG")} is BELOW your cost (${r.costKobo ? naira_(r.costKobo) : "?"}). You lose money on every ${label} code.` }
          : { ok: true, text: `${label} now sells for ₦${naira.toLocaleString("en-NG")}${r.costKobo ? ` (your cost ≈ ${naira_(r.costKobo)})` : ""}.` });
      setEditing(null);
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="form-error" role="alert">{error}</div>;
  if (!data) return <p className="muted" role="status">Loading…</p>;
  const m = Number(markup);
  const example = data.usdRateKobo ? Math.ceil(((500 * data.usdRateKobo) / 1000) * (1 + (Number.isFinite(m) ? m : 0) / 100) / 1000) * 1000 : 0;
  const profit = data.stats.revenueKobo - data.stats.costKobo;
  const f5 = data.config.fivesim;

  return (
    <>
      {!data.configured && <div className="form-error" role="alert">TextVerified isn&apos;t connected: add TEXTVERIFIED_API_KEY and TEXTVERIFIED_API_USERNAME in Vercel, then redeploy.</div>}
      <div className="tiles">
        <div className="tile glass">
          <div className="tile-label">TextVerified balance</div>
          <div className="tile-num">{data.balance.usd !== null ? `$${data.balance.usd.toFixed(2)}` : "–"}</div>
          <div className="muted tile-sub">{data.balance.error ?? (data.usdRateKobo && data.balance.usd !== null ? `≈ ${naira(Math.round(data.balance.usd * data.usdRateKobo))} · top up on textverified.com` : "top up on textverified.com")}</div>
        </div>
        <div className="tile glass"><div className="tile-label">Codes delivered</div><div className="tile-num">{data.stats.completed}</div><div className="muted tile-sub">{data.stats.refunded} refunded · {data.stats.pending} waiting</div></div>
        <div className="tile glass"><div className="tile-label">Profit</div><div className="tile-num">{naira(profit)}</div><div className="muted tile-sub">{naira(data.stats.revenueKobo)} sales − {naira(data.stats.costKobo)} cost (today&apos;s $ rate)</div></div>
      </div>

      <section className="card glass">
        <h2>Price</h2>
        <form style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={(e) => { e.preventDefault(); void act({ action: "config", markupPercent: Number(markup) }, "Markup saved. New prices apply straight away."); }}>
          <div className="field">
            <label htmlFor="vm">Markup on TextVerified&apos;s price (%)</label>
            <input id="vm" className="input" inputMode="decimal" value={markup} onChange={(e) => setMarkup(e.target.value)} style={{ maxWidth: 180 }} />
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            {example ? <>Example: a code that costs you $0.50 sells for <strong>{naira(example)}</strong> at {markup || 0}%. Prices use the site&apos;s dollar rate ({naira(data.usdRateKobo)} per $1) and round up to the next ₦10.</> : "Set the dollar rate in Admin → Pricing first."}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" disabled={busy}>Save markup</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void act({ action: "config", enabled: !data.config.enabled }, data.config.enabled ? "Paused: customers can't buy codes." : "Live: customers can buy codes.")}>
              {data.config.enabled ? "Pause sales" : "Resume sales"}
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>Status: <strong>{data.config.enabled ? "On sale" : "Paused"}</strong></p>
        </form>
        {msg && <div className={msg.ok ? "form-ok" : "form-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}
      </section>

      <section className="card glass">
        <h2>Second supplier</h2>
        <p className="muted" style={{ fontSize: 13 }}>
          5sim has numbers from many countries. The apps you list here are sold from 5sim instead of TextVerified: the customer picks a country, and only countries
          where enough numbers really receive the code are offered. If nothing passes, the app goes back to the US number.
        </p>
        {!data.fivesim.configured ? (
          <div className="form-error" role="alert">Not connected: add FIVESIM_API_KEY in Vercel (5sim.net → Profile → API key), then redeploy.</div>
        ) : (
          <p className="muted" style={{ fontSize: 13 }}>
            5sim balance: <strong>{data.fivesim.balance.usd !== null ? `$${data.fivesim.balance.usd.toFixed(2)}` : "–"}</strong>{data.fivesim.balance.error ? ` (${data.fivesim.balance.error})` : " · top up on 5sim.net"} · Status: <strong>{f5.enabled ? "On" : "Off"}</strong>
          </p>
        )}
        <form style={{ display: "flex", flexDirection: "column", gap: 12 }} onSubmit={(e) => { e.preventDefault(); void act({ action: "fivesim", minRate: Number(fs.minRate), markupPercent: Number(fs.markup), apps: fs.apps }, "Second supplier settings saved."); }}>
          <div className="field">
            <label htmlFor="fs-apps">Apps sold from 5sim (one per line)</label>
            <textarea id="fs-apps" className="input" rows={3} value={fs.apps} onChange={(e) => setFs({ ...fs, apps: e.target.value })} placeholder="telegram" style={{ maxWidth: 320 }} />
            <span className="muted" style={{ fontSize: 13 }}>Use the app&apos;s name from the list below. If 5sim calls it something else, write ourname=5simname.</span>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div className="field"><label htmlFor="fs-rate">Lowest delivery rate to sell (%)</label><input id="fs-rate" className="input" inputMode="numeric" value={fs.minRate} onChange={(e) => setFs({ ...fs, minRate: e.target.value })} style={{ maxWidth: 140 }} /></div>
            <div className="field"><label htmlFor="fs-markup">Markup on 5sim&apos;s price (%)</label><input id="fs-markup" className="input" inputMode="decimal" value={fs.markup} onChange={(e) => setFs({ ...fs, markup: e.target.value })} style={{ maxWidth: 140 }} /></div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>An app&apos;s fixed price still applies when it is higher than cost + this markup, so a 5sim number is never sold below that.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" disabled={busy}>Save</button>
            <button type="button" className="btn btn-ghost" disabled={busy || !data.fivesim.configured} onClick={() => void act({ action: "fivesim", enabled: !f5.enabled }, f5.enabled ? "5sim is off: every app uses TextVerified again." : "5sim is on for the apps listed.")}>
              {f5.enabled ? "Turn 5sim off" : "Turn 5sim on"}
            </button>
          </div>
        </form>
        {data.fivesim.preview.map((p) => (
          <div key={p.app}>
            <h3 style={{ fontSize: 15, margin: "8px 0 4px" }}>{p.app}: what customers would see now</h3>
            {p.error ? <div className="form-error" role="alert">5sim doesn&apos;t know “{p.product}”. Check the name.</div> : p.countries.length === 0 ? <div className="empty">No country reaches {f5.minRate}% right now, so {p.app} uses the US number.</div> : (
              <ul className="vc-admin-list">
                {p.countries.map((c) => (
                  <li key={c.label}><span><strong>{c.label}</strong></span><span className="muted" style={{ fontSize: 13 }}>{c.rate}% delivered · cost ${c.costUsd.toFixed(2)}</span><span>{naira(c.priceKobo)}</span></li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {data.fivesim.bySupplier.length > 0 && (
          <p className="muted" style={{ fontSize: 13 }}>
            Last 30 days: {data.fivesim.bySupplier.map((b) => `${b.provider === "fivesim" ? "5sim" : "TextVerified"} ${b.completed} delivered / ${b.refunded} refunded`).join(" · ")}
          </p>
        )}
      </section>

      <section className="card glass">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <h2>Apps ({data.services.length})</h2>
          <button type="button" className="btn btn-ghost ap-mini" disabled={busy || !data.configured} onClick={() => void act({ action: "sync" }, "App list refreshed from TextVerified.")}>Refresh list</button>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Tap <strong>Set price</strong> to give an app its own fixed Naira price instead of the markup. The list refreshes itself daily{data.config.syncedAt ? ` (last: ${new Date(data.config.syncedAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })})` : ""}. Prices show once someone has looked an app up.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps" aria-label="Search apps" style={{ flex: "1 1 200px" }} />
          <label className="ap-toggle"><input type="checkbox" checked={onlyHidden} onChange={(e) => setOnlyHidden(e.target.checked)} /><span>Hidden only</span></label>
          <label className="ap-toggle"><input type="checkbox" checked={onlyFixed} onChange={(e) => setOnlyFixed(e.target.checked)} /><span>Fixed prices only</span></label>
        </div>
        <ul className="vc-admin-list">
          {services.slice(0, 200).map((s) => (
            <li key={s.name} style={{ flexDirection: "column", alignItems: "stretch" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  <strong>{s.label}</strong>
                  {s.fixedPriceKobo && <span className="ap-tag ok" style={{ marginLeft: 6 }}>Fixed {naira(s.fixedPriceKobo)}</span>}
                  {s.hidden && <span className="ap-tag" style={{ marginLeft: 6 }}>Hidden</span>}
                </span>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={() => { setEditing(editing === s.name ? null : s.name); setPriceInput(s.fixedPriceKobo ? String(s.fixedPriceKobo / 100) : ""); }}>
                    {s.fixedPriceKobo ? "Change price" : "Set price"}
                  </button>
                  <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={() => void act({ action: "hide", names: [s.name], hidden: !s.hidden }, s.hidden ? `${s.label} is back on sale.` : `${s.label} hidden from customers.`)}>
                    {s.hidden ? "Show" : "Hide"}
                  </button>
                </span>
              </div>
              <span className="muted" style={{ fontSize: 13 }}>
                {s.costMilli ? <>Cost ${(s.costMilli / 1000).toFixed(2)}{s.costKobo ? ` ≈ ${naira(s.costKobo)}` : ""} · with markup {s.markupPriceKobo ? naira(s.markupPriceKobo) : "–"}{s.fixedPriceKobo ? <> · <strong>customers pay {naira(s.fixedPriceKobo)}</strong></> : ""}</> : s.fixedPriceKobo ? `Customers pay ${naira(s.fixedPriceKobo)} (cost not checked yet)` : "Not priced yet: open it once to fetch its cost"}
              </span>
              {editing === s.name && (
                <form className="vc-price-form" onSubmit={(e) => { e.preventDefault(); const n = Number(priceInput.replace(/[₦,\s]/g, "")); if (!(n > 0)) { setMsg({ ok: false, text: "Enter a price in Naira, e.g. 2500." }); return; } void savePrice(s.name, s.label, n); }}>
                  <label htmlFor={`fp-${s.name}`} className="muted" style={{ fontSize: 13 }}>Fixed price (₦)</label>
                  <input id={`fp-${s.name}`} className="input" inputMode="decimal" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} placeholder="e.g. 2500" autoFocus style={{ maxWidth: 160 }} />
                  <button className="btn btn-primary ap-mini" disabled={busy}>Save</button>
                  {s.fixedPriceKobo && <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={() => void savePrice(s.name, s.label, null)}>Use markup instead</button>}
                  <button type="button" className="btn btn-ghost ap-mini" onClick={() => setEditing(null)}>Cancel</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {services.length > 200 && <p className="muted" style={{ fontSize: 13 }}>Showing 200 of {services.length}. Search to find others.</p>}
      </section>

      <section className="card glass">
        <h2>Recent</h2>
        {data.recent.length === 0 ? <div className="empty">No codes sold yet.</div> : (
          <ul className="vc-admin-list">
            {data.recent.map((r) => (
              <li key={r.id}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong>{r.service}</strong> <span className="muted" style={{ fontSize: 13 }}>{r.provider === "fivesim" ? `5sim${r.country ? ` · ${r.country}` : ""} · ` : ""}{r.email}</span></span>
                <span className="muted" style={{ fontSize: 13 }}>{new Date(r.createdAt).toLocaleString("en-NG", { dateStyle: "short", timeStyle: "short" })}</span>
                <span><span className={`ap-tag${r.status === "completed" ? " ok" : ""}`}>{r.status}</span> {r.status === "completed" ? naira(r.priceKobo) : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
