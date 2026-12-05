"use client";

import { useCallback, useEffect, useState } from "react";
import { cardQuote, centsLabel, type CardConfig } from "@/core/vcards";
import { api, naira } from "./api";

type Row = { provider: "flutterwave" | "sudo"; id: string; publicId: number; last4: string | null; nameOnCard: string; status: string; createdAt: string; userId: string; name: string; email: string };
type Waiting = { provider: "flutterwave" | "sudo"; verifying: boolean; id: string; kind: "create" | "fund" | "close"; usdCents: number; amountKobo: number; createdAt: string; cardPublicId: number; last4: string | null; userId: string; name: string; email: string };
type Data = { config: CardConfig; rateKobo: number; cards: Row[]; waiting: Waiting[]; providers: { flutterwave: { configured: boolean }; sudo: { configured: boolean; usdBalanceCents: number | null; error: string | null } }; totals: { open: number; loadedCents: number; takenKobo: number; refundedKobo: number } };
type Msg = { ok: boolean; text: string } | null;
const when = (d: string) => new Date(d).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const KIND = { create: "New card", fund: "Top-up", close: "Card closure" } as const;

export function AdminCards() {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [f, setF] = useState({ markup: "", createFee: "", fundFee: "", refundCut: "", min: "", max: "", maxCards: "", debit: "USD" as "USD" | "NGN", provider: "flutterwave" as "flutterwave" | "sudo" });
  const [ids, setIds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const d = await api<Data>("/api/admin/cards");
      setData(d);
      const c = d.config;
      setF({ markup: String(c.markupBps / 100), createFee: String(c.createFeeKobo / 100), fundFee: String(c.fundFeeBps / 100), refundCut: String(c.refundCutBps / 100), min: String(c.minUsdCents / 100), max: String(c.maxUsdCents / 100), maxCards: String(c.maxCards), debit: c.debitCurrency, provider: c.provider });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!data) return msg ? <div className="form-error" role="alert">{msg.text}</div> : <p className="muted" role="status">Loading…</p>;

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const draft: CardConfig = { markupBps: Math.round(Number(f.markup) * 100), createFeeKobo: Math.round(Number(f.createFee) * 100), fundFeeBps: Math.round(Number(f.fundFee) * 100), refundCutBps: Math.round(Number(f.refundCut) * 100), minUsdCents: Math.round(Number(f.min) * 100), maxUsdCents: Math.round(Number(f.max) * 100), maxCards: Math.round(Number(f.maxCards)), debitCurrency: f.debit, provider: f.provider };
  const example = cardQuote(2000, data.rateKobo, { ...draft, minUsdCents: 100, maxUsdCents: 1_000_000 }, "create");

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy("save"); setMsg(null);
    try { await api("/api/admin/cards", { config: draft }); setMsg({ ok: true, text: "Saved. New cards and top-ups use these numbers from now." }); await load(); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); } finally { setBusy(null); }
  }
  async function pickProvider(id: "flutterwave" | "sudo") {
    if (!window.confirm(`Make new cards with ${id === "sudo" ? "Sudo Africa" : "Flutterwave"} from now on? Existing cards are not affected.`)) return;
    setBusy("prov"); setMsg(null);
    try { await api("/api/admin/cards", { config: { provider: id } }); setMsg({ ok: true, text: "Saved. New cards will be made with that company." }); await load(); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); } finally { setBusy(null); }
  }
  async function settle(w: Waiting, outcome: "happened" | "didnt") {
    const q = outcome === "happened"
      ? (w.kind === "close" ? `Confirm the ${centsLabel(w.usdCents)} DID come off the card? ${naira(w.amountKobo)} goes to the customer's wallet.` : `Confirm Flutterwave DID ${w.kind === "create" ? "create this card" : "add the money"}? The customer's ${naira(w.amountKobo)} is taken.`)
      : (w.kind === "close" ? "Confirm the money did NOT come off the card? Nothing is paid; the customer can try again." : `Confirm Flutterwave did NOT do it? ${naira(w.amountKobo)} goes back to the customer.`);
    if (!window.confirm(q)) return;
    setBusy(w.id); setMsg(null);
    try { await api("/api/admin/cards", { settle: w.id, outcome, providerCardId: ids[w.id]?.trim() || undefined }); setMsg({ ok: true, text: "Settled. The customer was emailed." }); await load(); }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }); } finally { setBusy(null); }
  }

  const NAMES = { flutterwave: "Flutterwave", sudo: "Sudo Africa" } as const;
  const toCheck = data.waiting.filter((w) => !w.verifying);
  const verifying = data.waiting.filter((w) => w.verifying);
  const chosen = data.config.provider;

  return (
    <>
      {msg && <div className={msg.ok ? "form-ok" : "form-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}

      {toCheck.length > 0 && (
        <section className="card glass">
          <h2>To check ({toCheck.length})</h2>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>The card company didn&apos;t answer clearly for these, so the customer&apos;s money is on hold. Look in that company&apos;s dashboard (Cards), then tell the site what happened.</p>
          <ul className="ap-list">
            {toCheck.map((w) => (
              <li key={w.id} className="ap-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}><div className="ap-row-title" style={{ fontWeight: 600 }}>{KIND[w.kind]}: {centsLabel(w.usdCents)}{w.last4 ? ` · card ••${w.last4}` : ""}</div>
                    <div className="muted ap-row-sub">{NAMES[w.provider]} · {when(w.createdAt)} · <a className="ap-link" href={`/admin/users/${w.userId}`}>{w.name}</a> · <span className="selectable">{w.email}</span></div></div>
                  <strong>{naira(w.amountKobo)}</strong>
                </div>
                {w.kind === "create" && <div className="field" style={{ margin: 0 }}><label htmlFor={`pc-${w.id}`} className="muted" style={{ fontSize: 13 }}>If the card WAS created: its card ID from {NAMES[w.provider]}</label>
                  <input id={`pc-${w.id}`} className="input" value={ids[w.id] ?? ""} onChange={(e) => setIds((x) => ({ ...x, [w.id]: e.target.value }))} spellCheck={false} /></div>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-primary ap-mini" disabled={busy === w.id} onClick={() => void settle(w, "happened")}>It went through</button>
                  <button type="button" className="btn btn-ghost ap-mini" disabled={busy === w.id} onClick={() => void settle(w, "didnt")}>It didn&apos;t happen{w.kind === "close" ? "" : ": refund"}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card glass">
        <h2>Card company</h2>
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>Which company makes <strong>new</strong> cards. Cards already made stay with the company that made them and keep working.</p>
        <ul className="ap-list">
          {(["flutterwave", "sudo"] as const).map((id) => {
            const ready = data.providers[id].configured;
            const sudo = data.providers.sudo;
            return (
              <li key={id} className="ap-row">
                <div style={{ minWidth: 0 }}>
                  <div className="ap-row-title" style={{ fontWeight: 600 }}>{NAMES[id]}{chosen === id ? " (in use)" : ""}</div>
                  <div className="muted ap-row-sub">
                    {!ready ? (id === "sudo" ? "Not connected yet: add SUDO_API_KEY in Vercel." : "Not connected: FLUTTERWAVE_SECRET_KEY is missing.")
                      : id === "sudo" ? (sudo.error ? `Connected, but: ${sudo.error}` : `Connected. Dollar balance at Sudo: ${sudo.usdBalanceCents === null ? "unknown" : centsLabel(sudo.usdBalanceCents)}. Customers give their BVN and home address; new cards can take a few minutes to be verified.`)
                      : "Connected. Card issuing must be approved by Flutterwave before real cards work."}
                  </div>
                </div>
                {chosen === id ? <span className="status ok">In use</span>
                  : <button type="button" className="btn btn-ghost ap-mini" disabled={busy === "prov" || !ready} onClick={() => void pickProvider(id)}>Use {NAMES[id]}</button>}
              </li>
            );
          })}
        </ul>
        {verifying.length > 0 && <p className="muted" style={{ fontSize: 14, margin: 0 }}>{verifying.length} new card{verifying.length === 1 ? " is" : "s are"} being verified by the card company right now. Nothing for you to do: the site settles them by itself.</p>}
      </section>

      <section className="card glass">
        <h2>Rate and fees</h2>
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>Today&apos;s site dollar rate is <strong>{naira(data.rateKobo)}</strong> per $1 (set under Boost: prices). Cards add your margin on top. The dollars come out of your balance at the card company, so keep it funded.</p>
        <form className="ap-subform" style={{ gap: 10 }} onSubmit={save}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-mk">Margin on the rate (%)</label><input id="ac-mk" className="input" inputMode="decimal" value={f.markup} onChange={set("markup")} /></div>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-cf">Fee to create a card (₦)</label><input id="ac-cf" className="input" inputMode="decimal" value={f.createFee} onChange={set("createFee")} /></div>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-ff">Fee on each top-up (%)</label><input id="ac-ff" className="input" inputMode="decimal" value={f.fundFee} onChange={set("fundFee")} /></div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-mn">Smallest load ($)</label><input id="ac-mn" className="input" inputMode="decimal" value={f.min} onChange={set("min")} /></div>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-mx">Largest load ($)</label><input id="ac-mx" className="input" inputMode="decimal" value={f.max} onChange={set("max")} /></div>
            <div className="field" style={{ flex: "1 1 150px" }}><label htmlFor="ac-mc">Cards per customer</label><input id="ac-mc" className="input" inputMode="numeric" value={f.maxCards} onChange={set("maxCards")} /></div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div className="field" style={{ flex: "1 1 220px" }}><label htmlFor="ac-rc">Kept back when a closed card&apos;s balance is refunded (%)</label><input id="ac-rc" className="input" inputMode="decimal" value={f.refundCut} onChange={set("refundCut")} /></div>
            <div className="field" style={{ flex: "1 1 220px" }}><label htmlFor="ac-db">Flutterwave only: pay for the dollars from your…</label>
              <select id="ac-db" className="input" value={f.debit} onChange={set("debit")}><option value="USD">Dollar balance</option><option value="NGN">Naira balance (Flutterwave converts)</option></select></div>
          </div>
          {!("error" in example) && <p className="muted" style={{ fontSize: 14, margin: 0 }}>Example: a new card with $20 on it costs the customer <strong>{naira(example.totalKobo)}</strong> ({naira(example.cardRateKobo)} per $1, {naira(example.feeKobo)} in fees). Your cost is $20 plus Flutterwave&apos;s own card fees.</p>}
          <div><button className="btn btn-primary" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Save"}</button></div>
        </form>
      </section>

      <section className="card glass">
        <h2>Cards</h2>
        <dl className="ap-facts">
          <dt>Open cards</dt><dd>{data.totals.open}</dd>
          <dt>Loaded so far</dt><dd>{centsLabel(data.totals.loadedCents)} ({naira(data.totals.takenKobo)} paid by customers)</dd>
          <dt>Refunded on closing</dt><dd>{naira(data.totals.refundedKobo)}</dd>
        </dl>
        {data.cards.length === 0 ? <div className="empty">No cards yet.</div> : (
          <ul className="ap-list">
            {data.cards.map((c) => (
              <li key={c.id} className="ap-row">
                <div style={{ minWidth: 0 }}><div className="ap-row-title">•••• {c.last4 ?? "····"} · {c.nameOnCard}</div>
                  <div className="muted ap-row-sub">#V-{c.publicId} · {NAMES[c.provider]} · {when(c.createdAt)} · <a className="ap-link" href={`/admin/users/${c.userId}`}>{c.name}</a> · <span className="selectable">{c.email}</span></div></div>
                <span className={`status ${c.status === "active" ? "ok" : c.status === "frozen" ? "warn" : c.status === "pending" ? "info" : ""}`}>{c.status === "active" ? "Active" : c.status === "frozen" ? "Frozen" : c.status === "pending" ? "Being set up" : "Closed"}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>Card numbers are never stored on the site or shown to admins. Only the customer can see their card number.</p>
      </section>
    </>
  );
}
