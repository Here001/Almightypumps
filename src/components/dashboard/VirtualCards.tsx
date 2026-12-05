"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cardQuote, cardRefundKobo, centsLabel, usdToCents, type CardConfig } from "@/core/vcards";
import { NG_STATES } from "@/core/shipping";
import { api } from "../api";
import { useCurrency } from "./Currency";
import { Copy, Sheet } from "./instantUi";

type Card = { id: string; publicId: number; last4: string | null; nameOnCard: string; currency: string; status: "pending" | "active" | "frozen" | "closed"; createdAt: string };
type Overview = {
  available: boolean; cardRateKobo: number; rateKobo: number; createFeeKobo: number; fundFeeBps: number; markupBps: number; refundCutBps: number;
  minUsdCents: number; maxUsdCents: number; maxCards: number; hasHolder: boolean; holderName: string | null; cards: Card[]; waiting: number;
  provider: "flutterwave" | "sudo"; needsBvn: boolean; wholeDollars: boolean;
};
type Shared = { expiry: string; nameOnCard: string; address: string; zip: string; balanceCents: number };
type Details = (Shared & { mode: "plain"; number: string; cvv: string }) | (Shared & { mode: "secure"; token: string; cardId: string; vaultId: string; script: string });
type Tx = { id: string; amountCents: number; credit: boolean; what: string; status: string; at: string | null };
type Msg = { ok: boolean; text: string } | null;

const STATUS: Record<Card["status"], { label: string; tone: string }> = {
  pending: { label: "Being set up", tone: "info" }, active: { label: "Active", tone: "ok" }, frozen: { label: "Frozen", tone: "warn" }, closed: { label: "Closed", tone: "" },
};
const cfgOf = (o: Overview): CardConfig => ({ markupBps: o.markupBps, createFeeKobo: o.createFeeKobo, fundFeeBps: o.fundFeeBps, refundCutBps: o.refundCutBps, minUsdCents: o.minUsdCents, maxUsdCents: o.maxUsdCents, maxCards: o.maxCards, debitCurrency: "USD", provider: o.provider });
const group4 = (n: string) => n.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();

/** Virtual dollar cards: create one from the wallet, add money, see the number, freeze or close it. */
export function VirtualCards({ balance, onAddMoney }: { balance: number; onAddMoney: () => void }) {
  const router = useRouter();
  const { charge } = useCurrency();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [editHolder, setEditHolder] = useState(false);
  const [openCard, setOpenCard] = useState<Card | null>(null);
  const load = useCallback(async () => {
    try { setData(await api<Overview>("/api/cards")); setError(null); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error && !data) return <section className="card glass"><div className="form-error" role="alert">{error}</div></section>;
  if (!data) return <section className="card glass"><p className="muted" role="status">Loading…</p></section>;

  const live = data.cards.filter((c) => c.status !== "closed");
  const closed = data.cards.filter((c) => c.status === "closed");
  const cents = usdToCents(amount);
  const quote = cents !== null ? cardQuote(cents, data.rateKobo, cfgOf(data), "create") : null;
  const total = quote && !("error" in quote) ? quote.totalKobo : 0;
  const short = total > balance ? total - balance : 0;
  const full = live.length >= data.maxCards;

  async function create() {
    setBusy(true); setMsg(null);
    try {
      const made = await api<{ pending?: boolean }>("/api/cards", { action: "create", amount });
      setAmount("");
      setMsg({ ok: true, text: made.pending ? "Almost there. The card company is checking your details, which can take a few minutes. Your money is on hold, not taken, and we'll email you when the card is ready." : "Your card is ready. Tap it below to see the card number." });
      await load(); router.refresh();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); await load(); router.refresh(); }
    finally { setBusy(false); }
  }

  return (
    <>
      {live.length > 0 && (
        <section className="card glass">
          <h2>My cards</h2>
          <ul className="vcard-list">
            {live.map((c) => (
              <li key={c.id}>
                <button type="button" className={`vcard${c.status === "frozen" ? " frozen" : ""}`} onClick={() => setOpenCard(c)} aria-label={`Card ending ${c.last4 ?? "…"}: open`}>
                  <span className="vcard-top"><span className="logo-mark" aria-hidden="true">AP</span><span className={`status ${STATUS[c.status].tone}`}>{STATUS[c.status].label}</span></span>
                  <span className="vcard-num">•••• •••• •••• {c.last4 ?? "••••"}</span>
                  <span className="vcard-bottom"><span>{c.nameOnCard}</span><span>USD</span></span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>Tap a card to see its number, add money, freeze it or close it.</p>
        </section>
      )}

      <section className="card glass">
        <h2>{live.length ? "Create another card" : "Create a dollar card"}</h2>
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>A virtual dollar card for paying online: subscriptions, apps, ads and shopping. You load it in Naira from your wallet.</p>
        {!data.available && <div className="form-error" role="status">Dollar cards are unavailable right now. Please check back later.</div>}
        {data.available && (
          <>
            <dl className="ap-facts">
              <dt>Rate</dt><dd>{charge(data.cardRateKobo)} per $1</dd>
              <dt>Card fee</dt><dd>{data.createFeeKobo ? `${charge(data.createFeeKobo)} once, when the card is made` : "Free"}</dd>
              {data.fundFeeBps > 0 && <><dt>Top-up fee</dt><dd>{data.fundFeeBps / 100}% of each amount you load</dd></>}
              <dt>You can load</dt><dd>{centsLabel(data.minUsdCents)} to {centsLabel(data.maxUsdCents)} at a time</dd>
            </dl>
            {!data.hasHolder || editHolder ? (
              <HolderForm full={data.needsBvn} onSaved={async () => { setEditHolder(false); await load(); }} onCancel={data.hasHolder ? () => setEditHolder(false) : undefined} />
            ) : full ? (
              <div className="empty">You have {data.maxCards} cards, the most allowed. Close one to create another.</div>
            ) : (
              <>
                <p style={{ fontSize: 14, margin: 0 }}>Name on the card: <strong>{data.holderName}</strong> <button type="button" className="ap-link" onClick={() => setEditHolder(true)}>Change details</button></p>
                <div className="field">
                  <label htmlFor="vc-amount">How many dollars to put on the card?</label>
                  <input id="vc-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder={`e.g. ${data.minUsdCents / 100 < 20 ? 20 : data.minUsdCents / 100}`} />
                  {amount && quote && "error" in quote && <span className="form-error" role="alert" style={{ padding: "6px 10px" }}>{quote.error}</span>}
                  {data.wholeDollars && cents !== null && cents % 100 !== 0 && <span className="form-error" role="alert" style={{ padding: "6px 10px" }}>Enter whole dollars for a new card, like 20.</span>}
                  {amount && cents === null && <span className="form-error" role="alert" style={{ padding: "6px 10px" }}>Enter a dollar amount, like 25 or 25.50.</span>}
                </div>
                {quote && !("error" in quote) && (
                  <>
                    <dl className="ap-facts">
                      <dt>{centsLabel(quote.usdCents)} on the card</dt><dd>{charge(quote.fxKobo)}</dd>
                      <dt>Fees</dt><dd>{charge(quote.feeKobo)}</dd>
                    </dl>
                    <div className="ap-total"><span>You pay</span><strong>{charge(quote.totalKobo)}</strong></div>
                  </>
                )}
                {msg && <div className={msg.ok ? "form-ok" : "form-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}
                {short > 0 ? (
                  <>
                    <div className="form-error" role="alert">Your balance is {charge(balance)}. Add {charge(short)} more.</div>
                    <button type="button" className="btn btn-primary" onClick={onAddMoney}>Add money</button>
                  </>
                ) : (
                  <button type="button" className="btn btn-primary" disabled={busy || !total || (data.wholeDollars && (cents ?? 0) % 100 !== 0)} onClick={() => void create()}>{busy ? "Creating your card…" : total ? `Create card for ${charge(total)}` : "Enter an amount"}</button>
                )}
              </>
            )}
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>The money is only taken if the card is created. If a payment is refused, check the card has enough on it: the shop&apos;s price plus any bank charge. Never share your card number or CVV with anyone, including us.</p>
          </>
        )}
      </section>

      {closed.length > 0 && (
        <section className="card glass">
          <details>
            <summary className="muted" style={{ cursor: "pointer", fontSize: 14 }}>Closed cards ({closed.length})</summary>
            <ul className="ap-list">
              {closed.map((c) => <li key={c.id} className="ap-row"><div><div className="ap-row-title">•••• {c.last4 ?? "••••"}</div><div className="muted ap-row-sub">{c.nameOnCard} · made {new Date(c.createdAt).toLocaleDateString("en-NG", { dateStyle: "medium" })}</div></div><span className="status">Closed</span></li>)}
            </ul>
          </details>
        </section>
      )}

      {openCard && <CardSheet card={openCard} overview={data} balance={balance} onAddMoney={onAddMoney} onClose={() => setOpenCard(null)} onChanged={async () => { await load(); router.refresh(); }} />}
    </>
  );
}

type SudoShow = { request: (o: Record<string, unknown>) => { render: (sel: string, css?: Record<string, unknown>) => void }; SERIALIZERS: { replace: (a: string, b: string) => unknown } };
declare global { interface Window { SecureProxy?: { create: (vaultId: string) => SudoShow } } }

/** Load the card company's secure viewer once. */
function loadSecureProxy(src: string): Promise<void> {
  if (window.SecureProxy) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.async = true;
    el.onload = () => resolve(); el.onerror = () => reject(new Error("load"));
    document.head.appendChild(el);
  });
}

/** One sensitive value (card number or CVV) drawn by the card company inside its own frame: it never touches our site's code. */
function SecureField({ d, what }: { d: Extract<Details, { mode: "secure" }>; what: "number" | "cvv2" }) {
  const id = `sp-${what}-${d.cardId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let off = false;
    loadSecureProxy(d.script).then(() => {
      if (off || !window.SecureProxy) return;
      const show = window.SecureProxy.create(d.vaultId);
      show.request({
        name: `${what}-text`, method: "GET", path: `/cards/${d.cardId}/secure-data/${what}`, headers: { Authorization: `Bearer ${d.token}` },
        htmlWrapper: "text", jsonPathSelector: `data.${what}`,
        serializers: what === "number" ? [show.SERIALIZERS.replace("(\\d{4})(\\d{4})(\\d{4})(\\d{4})", "$1 $2 $3 $4 ")] : [],
      }).render(`#${id}`, { color: "#F4F2EE", "font-family": "ui-monospace, Menlo, monospace", "font-size": "17px", "letter-spacing": "0.04em" });
    }).catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [d, what, id]);
  if (failed) return <span className="form-error" role="alert" style={{ padding: "6px 10px" }}>Couldn&apos;t load the secure viewer. Check your connection and try again.</span>;
  return <span id={id} className="vcard-secure" aria-label={what === "number" ? "Card number" : "CVV"} />;
}

function HolderForm({ onSaved, onCancel, full }: { onSaved: () => Promise<void>; onCancel?: () => void; full: boolean }) {
  const [f, setF] = useState({ firstName: "", lastName: "", dob: "", gender: "", title: "", phone: "", address: "", city: "", state: "", postalCode: "", bvn: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api("/api/cards", { action: "holder", ...f }); await onSaved(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <form className="ap-subform" style={{ gap: 10 }} onSubmit={save}>
      <strong style={{ fontSize: 15 }}>Your details for the card</strong>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>The card company needs these to make a card in your name. Use the name on your ID. They are stored encrypted.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div className="field" style={{ flex: "1 1 160px" }}><label htmlFor="vh-fn">First name</label><input id="vh-fn" className="input" value={f.firstName} onChange={set("firstName")} autoComplete="given-name" required /></div>
        <div className="field" style={{ flex: "1 1 160px" }}><label htmlFor="vh-ln">Last name</label><input id="vh-ln" className="input" value={f.lastName} onChange={set("lastName")} autoComplete="family-name" required /></div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div className="field" style={{ flex: "1 1 160px" }}><label htmlFor="vh-dob">Date of birth</label><input id="vh-dob" className="input" type="date" value={f.dob} onChange={set("dob")} required /></div>
        <div className="field" style={{ flex: "1 1 110px" }}><label htmlFor="vh-ti">Title</label>
          <select id="vh-ti" className="input" value={f.title} onChange={set("title")} required><option value="">Choose</option><option value="MR">Mr</option><option value="MRS">Mrs</option><option value="MISS">Miss</option><option value="MS">Ms</option></select></div>
        <div className="field" style={{ flex: "1 1 110px" }}><label htmlFor="vh-ge">Gender</label>
          <select id="vh-ge" className="input" value={f.gender} onChange={set("gender")} required><option value="">Choose</option><option value="M">Male</option><option value="F">Female</option></select></div>
      </div>
      <div className="field"><label htmlFor="vh-ph">Phone number</label><input id="vh-ph" className="input" inputMode="tel" value={f.phone} onChange={set("phone")} placeholder="0803 123 4567" autoComplete="tel" required /></div>
      {full && (
        <>
          <div className="field"><label htmlFor="vh-ad">Home address</label><input id="vh-ad" className="input" value={f.address} onChange={set("address")} placeholder="House number and street" autoComplete="address-line1" required /></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div className="field" style={{ flex: "1 1 140px" }}><label htmlFor="vh-ci">City or town</label><input id="vh-ci" className="input" value={f.city} onChange={set("city")} autoComplete="address-level2" required /></div>
            <div className="field" style={{ flex: "1 1 140px" }}><label htmlFor="vh-st">State</label>
              <select id="vh-st" className="input" value={f.state} onChange={set("state")} required><option value="">Choose</option>{NG_STATES.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
            <div className="field" style={{ flex: "1 1 120px" }}><label htmlFor="vh-pc">Postal code</label><input id="vh-pc" className="input" inputMode="numeric" value={f.postalCode} onChange={set("postalCode")} placeholder="100001" autoComplete="postal-code" required /></div>
          </div>
          <div className="field"><label htmlFor="vh-bvn">BVN (11 digits)</label><input id="vh-bvn" className="input" inputMode="numeric" value={f.bvn} onChange={set("bvn")} autoComplete="off" required />
            <span className="muted" style={{ fontSize: 13 }}>The card company uses your BVN to confirm it&apos;s you. We pass it to them once and don&apos;t keep it. Dial *565*0# to see your BVN. Your name, date of birth and phone must match it.</span></div>
        </>
      )}
      {err && <div className="form-error" role="alert">{err}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save and continue"}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Back</button>}
      </div>
    </form>
  );
}

function CardSheet({ card, overview, balance, onAddMoney, onClose, onChanged }: { card: Card; overview: Overview; balance: number; onAddMoney: () => void; onClose: () => void; onChanged: () => Promise<void> }) {
  const { charge } = useCurrency();
  const [status, setStatus] = useState(card.status);
  const [left, setLeft] = useState<number | null>(null);
  const [details, setDetails] = useState<Details | null>(null);
  const [txs, setTxs] = useState<Tx[] | null>(null);
  const [mode, setMode] = useState<"" | "fund" | "close">("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const usable = status === "active" || status === "frozen";

  const refresh = useCallback(() => api<{ balanceCents: number }>(`/api/cards/${card.id}`).then((b) => setLeft(b.balanceCents)).catch(() => setLeft(null)), [card.id]);
  useEffect(() => { if (card.status !== "pending") void refresh(); }, [refresh, card.status]);
  // Hide the card number again after a minute, or when the sheet closes.
  useEffect(() => { if (!details) return; const t = setTimeout(() => setDetails(null), 60_000); return () => clearTimeout(t); }, [details]);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  }
  const show = () => run(async () => { const d = await api<Details>(`/api/cards/${card.id}?view=details`); setDetails(d); setLeft(d.balanceCents); });
  const freeze = (on: boolean) => run(async () => { await api("/api/cards", { action: on ? "freeze" : "unfreeze", cardId: card.id }); setStatus(on ? "frozen" : "active"); setDetails(null); setMsg({ ok: true, text: on ? "Card frozen. No payments will go through until you unfreeze it." : "Card unfrozen. It works again." }); await onChanged(); });
  const fund = () => run(async () => { await api("/api/cards", { action: "fund", cardId: card.id, amount }); setAmount(""); setMode(""); setMsg({ ok: true, text: "Money added to your card." }); await refresh(); await onChanged(); });
  const close = () => run(async () => {
    const r = await api<{ closed: boolean; refundedKobo: number }>("/api/cards", { action: "close", cardId: card.id });
    setMode(""); setDetails(null);
    if (r.closed) setStatus("closed");
    setMsg({ ok: true, text: `${r.refundedKobo ? `${charge(r.refundedKobo)} is back in your wallet. ` : ""}${r.closed ? "This card is closed for good." : "We couldn't finish closing the card. Please tap Close card again in a minute."}` });
    setLeft(0); await onChanged();
  });

  const cents = usdToCents(amount);
  const quote = cents !== null ? cardQuote(cents, overview.rateKobo, cfgOf(overview), "fund") : null;
  const total = quote && !("error" in quote) ? quote.totalKobo : 0;
  const short = total > balance ? total - balance : 0;
  const back = left ? cardRefundKobo(left, overview.rateKobo, cfgOf(overview)) : 0;

  return (
    <Sheet title={`Card ending ${card.last4 ?? "…"}`} kicker={`${card.nameOnCard} · US dollars`} onClose={onClose}>
      <div className="tr-summary">
        <div><span className="muted">On the card</span><strong>{left === null ? "…" : centsLabel(left)}</strong></div>
        <div><span className="muted">Status</span><strong>{STATUS[status].label}</strong></div>
      </div>
      {status === "pending" && <div className="tr-status info" role="status">The card company is checking your details before the card can be used. This can take a few minutes. Your money is on hold, not taken, and we&apos;ll email you when it&apos;s ready.</div>}

      {usable && (details ? (
        <div className="vcard-details">
          <dl className="ap-facts">
            {details.mode === "plain"
              ? <><dt>Card number</dt><dd><code className="ap-code">{group4(details.number)}</code> <Copy text={details.number.replace(/\s/g, "")} /></dd></>
              : <><dt>Card number</dt><dd><SecureField d={details} what="number" /></dd></>}
            <dt>Expires</dt><dd><code className="ap-code">{details.expiry}</code> <Copy text={details.expiry} /></dd>
            {details.mode === "plain"
              ? <><dt>CVV</dt><dd><code className="ap-code">{details.cvv}</code> <Copy text={details.cvv} /></dd></>
              : <><dt>CVV</dt><dd><SecureField d={details} what="cvv2" /></dd></>}
            <dt>Name</dt><dd>{details.nameOnCard}</dd>
            {details.address && <><dt>Billing address</dt><dd className="selectable">{details.address}</dd></>}
            {details.zip && <><dt>ZIP code</dt><dd><code className="ap-code">{details.zip}</code> <Copy text={details.zip} /></dd></>}
          </dl>
          <button type="button" className="btn btn-ghost ap-mini" onClick={() => setDetails(null)}>Hide card number</button>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Hidden again after one minute. Never share these with anyone, including us.{details.mode === "secure" ? " The number and CVV are shown by the card company's secure viewer; press and hold to copy them. If they don't appear, tap Help." : ""}</p>
        </div>
      ) : (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void show()}>{busy ? "Loading…" : "Show card number"}</button>
      ))}

      {usable && mode === "" && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {status === "active" && <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={() => { setMode("fund"); setMsg(null); }}>Add money</button>}
          <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={() => void freeze(status !== "frozen")}>{status === "frozen" ? "Unfreeze card" : "Freeze card"}</button>
          <button type="button" className="btn btn-ghost ap-mini" disabled={busy} onClick={async () => { setTxs(null); try { setTxs(await api<Tx[]>(`/api/cards/${card.id}?view=transactions`)); } catch { setTxs([]); } }}>Payments</button>
          <button type="button" className="btn btn-ghost ap-mini tr-report" disabled={busy} onClick={() => { setMode("close"); setMsg(null); }}>Close card</button>
        </div>
      )}

      {mode === "fund" && (
        <div className="tr-form">
          <strong>Add money to this card</strong>
          <div className="field"><label htmlFor="vc-fund">How many dollars?</label>
            <input id="vc-fund" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} autoFocus />
            {amount && quote && "error" in quote && <span className="form-error" role="alert" style={{ padding: "6px 10px" }}>{quote.error}</span>}
          </div>
          {total > 0 && <div className="ap-total"><span>You pay</span><strong>{charge(total)}</strong></div>}
          {short > 0 && <div className="form-error" role="alert">Your balance is {charge(balance)}. Add {charge(short)} more.</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {short > 0 ? <button type="button" className="btn btn-primary ap-mini" onClick={onAddMoney}>Add money to wallet</button>
              : <button type="button" className="btn btn-primary ap-mini" disabled={busy || !total} onClick={() => void fund()}>{busy ? "Adding…" : total ? `Add ${centsLabel(cents ?? 0)}` : "Enter an amount"}</button>}
            <button type="button" className="btn btn-ghost ap-mini" onClick={() => setMode("")}>Back</button>
          </div>
        </div>
      )}

      {mode === "close" && (
        <div className="tr-form">
          <strong>Close this card for good?</strong>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>The card stops working and can&apos;t be reopened. Cancel any subscriptions on it first.{left ? ` The ${centsLabel(left)} left on it comes back to your wallet as about ${charge(back)}.` : ""}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary ap-mini" disabled={busy} onClick={() => void close()}>{busy ? "Closing…" : "Yes, close the card"}</button>
            <button type="button" className="btn btn-ghost ap-mini" onClick={() => setMode("")}>Keep it</button>
          </div>
        </div>
      )}

      {msg && <div className={msg.ok ? "form-ok" : "form-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</div>}

      {txs && (
        <section aria-label="Payments on this card">
          <strong style={{ fontSize: 15 }}>Payments in the last 90 days</strong>
          {txs.length === 0 ? <p className="muted" style={{ fontSize: 14 }}>Nothing yet.</p> : (
            <ul className="ap-list">
              {txs.map((t) => (
                <li key={t.id} className="ap-row">
                  <div style={{ minWidth: 0 }}><div className="ap-row-title">{t.what}</div><div className="muted ap-row-sub">{t.at ? new Date(t.at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : ""}{t.status ? ` · ${t.status}` : ""}</div></div>
                  <strong>{t.credit ? "+" : "−"}{centsLabel(t.amountCents)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Sheet>
  );
}
