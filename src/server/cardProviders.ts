/**
 * The companies that issue virtual dollar cards for us. Each one implements the same small set of actions so the rest
 * of the card code (src/server/vcards.ts) doesn't care which is in use. A card keeps the provider it was made with.
 *
 *  - Flutterwave v3 virtual cards (field names from memory: check `[vcards]` logs on the first real calls).
 *  - Sudo Africa (docs.sudo.africa, read 2026-12-05): customer (BVN) → POST /cards {USD, MasterCard, issuerCountry USA,
 *    debitAccountId = our USD settlement account} → the card may be `pending` while their partner verifies the
 *    customer → top up = POST /accounts/transfer into the card's account → freeze = PUT status inactive →
 *    close = PUT status canceled with creditAccountId (the balance returns to our settlement account).
 *    Card number / CVV are shown by Sudo's Secure Proxy in the customer's browser: they never reach our server.
 *
 * Errors: a clear refusal is AppError code PAYMENT_PROVIDER_ERROR; anything unclear (time-out, 5xx) is PROVIDER_UNCLEAR.
 */
import type { HolderInput } from "@/core/vcards";
import { readSetting, writeSetting } from "./appSettings";
import type { Db } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { flutterwave } from "./payments";

export type ProviderId = "flutterwave" | "sudo";
export type CardRef = { providerCardId: string; providerAccountId: string | null };
export type LiveStatus = "active" | "pending" | "frozen" | "closed";
export type LiveCard = { status: LiveStatus; balanceCents: number; last4: string | null; expiry: string; why?: string; accountId?: string | null };
export type CardSecrets =
  | { mode: "plain"; number: string; cvv: string; expiry: string; nameOnCard: string; address: string; zip: string; balanceCents: number }
  | { mode: "secure"; token: string; cardId: string; vaultId: string; script: string; expiry: string; nameOnCard: string; address: string; zip: string; balanceCents: number };
export type CardTx = { id: string; amountCents: number; credit: boolean; what: string; status: string; at: string | null };
export type StoredHolder = HolderInput & { sudoCustomerId?: string };

export interface CardProvider {
  id: ProviderId;
  label: string;
  configured(): boolean;
  /** Whole dollars only when creating a card? */
  wholeDollars: boolean;
  create(db: Db, a: { holder: StoredHolder; email: string; usdCents: number; debitCurrency: "USD" | "NGN" }): Promise<CardRef & { last4: string | null; status: "active" | "pending" }>;
  get(db: Db, c: CardRef): Promise<LiveCard>;
  fund(db: Db, c: CardRef, usdCents: number, a: { debitCurrency: "USD" | "NGN"; reference: string }): Promise<void>;
  freeze(db: Db, c: CardRef, on: boolean): Promise<void>;
  /** Take what's left off the card and end it. Returns false if the card couldn't be ended yet (money is already safe). */
  close(db: Db, c: CardRef, leftCents: number): Promise<{ ended: boolean }>;
  transactions(db: Db, c: CardRef): Promise<CardTx[]>;
  secrets(db: Db, c: CardRef, nameOnCard: string, holder: StoredHolder | null): Promise<CardSecrets>;
}

const cents = (v: unknown) => Math.max(0, Math.round(Number(v ?? 0) * 100));
const digits4 = (s: string | undefined | null) => (s ?? "").replace(/\D/g, "").slice(-4) || null;
export const providerReason = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^(Flutterwave|Sudo):\s*/, "").slice(0, 300);

/** True when the card company clearly said no (safe to give the money back); false when we can't be sure it didn't happen. */
export function definiteNo(e: unknown): boolean {
  if (!(e instanceof AppError) || e.code !== "PAYMENT_PROVIDER_ERROR") return false;
  return !/^Flutterwave:\s*(|Gateway Time-?out|Bad Gateway|Internal Server Error|Service Unavailable)$/i.test(e.message.trim());
}

/* ---------------- Flutterwave ---------------- */

type FlwCard = { id: string; amount?: string | number; card_pan?: string; masked_pan?: string; cvv?: string; expiration?: string; name_on_card?: string; address_1?: string; city?: string; state?: string; zip_code?: string; is_active?: boolean };
type FlwTx = { id?: number; amount?: number; product?: string; gateway_reference_details?: string; reference?: string; status?: string; narration?: string; indicator?: string; created_at?: string };
const fid = (c: CardRef) => encodeURIComponent(c.providerCardId);

const flw: CardProvider = {
  id: "flutterwave", label: "Flutterwave", wholeDollars: false,
  configured: () => Boolean(env().FLUTTERWAVE_SECRET_KEY),
  async create(_db, { holder, email, usdCents, debitCurrency }) {
    const card = await flutterwave<FlwCard>("/virtual-cards", {
      method: "POST",
      body: JSON.stringify({
        currency: "USD", amount: usdCents / 100, debit_currency: debitCurrency, billing_name: `${holder.firstName} ${holder.lastName}`,
        first_name: holder.firstName, last_name: holder.lastName, date_of_birth: holder.dob.replace(/-/g, "/"),
        email, phone: holder.phone, title: holder.title, gender: holder.gender,
      }),
    });
    if (!card?.id) throw new AppError(504, "PROVIDER_UNCLEAR", "Flutterwave: no card id in the reply");
    return { providerCardId: String(card.id), providerAccountId: null, last4: digits4(card.card_pan ?? card.masked_pan), status: "active" };
  },
  async get(_db, c) {
    const live = await flutterwave<FlwCard>(`/virtual-cards/${fid(c)}`);
    return { status: live.is_active === false ? "frozen" : "active", balanceCents: cents(live.amount), last4: digits4(live.card_pan ?? live.masked_pan), expiry: live.expiration ?? "" };
  },
  async fund(_db, c, usdCents, { debitCurrency }) {
    await flutterwave<unknown>(`/virtual-cards/${fid(c)}/fund`, { method: "POST", body: JSON.stringify({ debit_currency: debitCurrency, amount: usdCents / 100 }) });
  },
  async freeze(_db, c, on) { await flutterwave<unknown>(`/virtual-cards/${fid(c)}/status/${on ? "block" : "unblock"}`, { method: "PUT" }); },
  async close(_db, c, leftCents) {
    if (leftCents > 0) await flutterwave<unknown>(`/virtual-cards/${fid(c)}/withdraw`, { method: "POST", body: JSON.stringify({ amount: leftCents / 100 }) });
    try { await flutterwave<unknown>(`/virtual-cards/${fid(c)}/terminate`, { method: "PUT" }); return { ended: true }; }
    catch (e) { console.error("[vcards] terminate failed", providerReason(e)); return { ended: false }; }
  },
  async transactions(_db, c) {
    const to = new Date(), from = new Date(to.getTime() - 90 * 86_400_000), d = (x: Date) => x.toISOString().slice(0, 10);
    const rows = await flutterwave<FlwTx[]>(`/virtual-cards/${fid(c)}/transactions?from=${d(from)}&to=${d(to)}&index=1&size=30`).catch(() => [] as FlwTx[]);
    return (Array.isArray(rows) ? rows : []).map((t) => ({
      id: String(t.id ?? t.reference ?? ""), amountCents: cents(t.amount), credit: /^c/i.test(t.indicator ?? ""),
      what: (t.gateway_reference_details || t.narration || t.product || "Card transaction").slice(0, 80), status: t.status ?? "", at: t.created_at ?? null,
    }));
  },
  async secrets(_db, c, nameOnCard) {
    const live = await flutterwave<FlwCard>(`/virtual-cards/${fid(c)}`);
    return { mode: "plain", number: live.card_pan ?? live.masked_pan ?? "", cvv: live.cvv ?? "", expiry: live.expiration ?? "", nameOnCard: live.name_on_card ?? nameOnCard,
      address: [live.address_1, live.city, live.state].filter(Boolean).join(", "), zip: live.zip_code ?? "", balanceCents: cents(live.amount) };
  },
};

/* ---------------- Sudo Africa ---------------- */

const SUDO_SCRIPT = "https://js.securepro.xyz/sudo-show/1.1/ACiWvWF9tYAez4M498DHs.min.js";
const sudoBase = () => env().SUDO_BASE_URL.replace(/\/+$/, "");
const sudoSandbox = () => /sandbox|localhost|127\.0\.0\.1/.test(sudoBase());
export const sudoVaultId = () => env().SUDO_VAULT_ID || (sudoSandbox() ? "we0dsa28s" : "vdl2xefo5");

/** Call Sudo's API. 4xx = a clear refusal; time-outs and 5xx = unclear. */
export async function sudo<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const key = env().SUDO_API_KEY;
  if (!key) throw new AppError(500, "CARDS_NOT_CONFIGURED", "Sudo cards aren't set up yet. Add SUDO_API_KEY.");
  let res: Response;
  try {
    res = await fetch(`${sudoBase()}${path}`, {
      method: init?.method ?? "GET", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(25_000), cache: "no-store",
    });
  } catch (e) { throw new AppError(504, "PROVIDER_UNCLEAR", `Sudo: no answer (${(e as Error).name})`); }
  const json = (await res.json().catch(() => ({}))) as { statusCode?: number; message?: string | string[]; data?: T };
  const msg = Array.isArray(json.message) ? json.message.join(" ") : (json.message ?? res.statusText);
  if (res.status >= 500) throw new AppError(504, "PROVIDER_UNCLEAR", `Sudo: ${msg}`);
  if (!res.ok || (typeof json.statusCode === "number" && json.statusCode >= 400)) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", `Sudo: ${msg}`);
  return json.data as T;
}

type SudoAccount = { _id: string; type?: string; currency?: string; availableBalance?: number; isDefault?: boolean };
type SudoIds = { usdAccountId: string; fundingSourceId: string };

/** Our USD settlement account and default funding source at Sudo (found once, then remembered). */
export async function sudoIds(db: Db, refresh = false): Promise<SudoIds> {
  const e = env();
  const saved = await readSetting<Partial<SudoIds>>(db, "sudo_ids", {});
  let usdAccountId = e.SUDO_USD_ACCOUNT_ID || (refresh ? "" : saved.usdAccountId ?? "");
  let fundingSourceId = e.SUDO_FUNDING_SOURCE_ID || (refresh ? "" : saved.fundingSourceId ?? "");
  if (!usdAccountId) {
    const accounts = await sudo<SudoAccount[]>("/accounts?type=account&currency=USD&page=0&limit=50");
    const usd = (accounts ?? []).filter((a) => a.currency === "USD" && a.type !== "wallet");
    usdAccountId = (usd.find((a) => a.isDefault) ?? usd[0])?._id ?? "";
    if (!usdAccountId) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Sudo: your Sudo account has no US dollar settlement account yet. Create one in the Sudo dashboard.");
  }
  if (!fundingSourceId) {
    const sources = await sudo<{ _id: string; type?: string; status?: string }[]>("/fundingsources");
    fundingSourceId = (sources ?? []).find((s) => s.type === "default" && s.status === "active")?._id ?? "";
    if (!fundingSourceId) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Sudo: no default funding source found on your Sudo account.");
  }
  if (usdAccountId !== saved.usdAccountId || fundingSourceId !== saved.fundingSourceId) await writeSetting(db, "sudo_ids", { usdAccountId, fundingSourceId });
  return { usdAccountId, fundingSourceId };
}

export async function sudoUsdBalanceCents(db: Db): Promise<number> {
  const { usdAccountId } = await sudoIds(db);
  const b = await sudo<{ availableBalance?: number }>(`/accounts/${encodeURIComponent(usdAccountId)}/balance`);
  return cents(b?.availableBalance);
}

const intl = (phone: string) => { const p = phone.replace(/[\s-]/g, ""); return p.startsWith("+") ? p : p.startsWith("234") ? `+${p}` : `+234${p.replace(/^0/, "")}`; };

/** Register the cardholder with Sudo (their card partner checks the BVN). The BVN is sent once and never stored by us. */
export async function sudoCreateCustomer(h: HolderInput & { bvn: string }, email: string): Promise<string> {
  const c = await sudo<{ _id?: string }>("/customers", {
    method: "POST",
    body: {
      type: "individual", name: `${h.firstName} ${h.lastName}`, phoneNumber: intl(h.phone), emailAddress: email, status: "active",
      individual: { firstName: h.firstName, lastName: h.lastName, dob: h.dob, identity: { type: "BVN", number: h.bvn } },
      billingAddress: { line1: h.address ?? "", city: h.city ?? "", state: h.state ?? "", country: "NG", postalCode: h.postalCode ?? "" },
    },
  });
  if (!c?._id) throw new AppError(504, "PROVIDER_UNCLEAR", "Sudo: no customer id in the reply");
  return c._id;
}

type SudoCard = { _id?: string; account?: string | { _id?: string }; maskedPan?: string; expiryMonth?: string; expiryYear?: string; status?: string; cancellationReason?: string };
const sid = (c: CardRef) => encodeURIComponent(c.providerCardId);
const sudoStatus = (s: string | undefined): LiveStatus => (s === "active" ? "active" : s === "pending" ? "pending" : s === "inactive" ? "frozen" : "closed");
const accountOf = (c: SudoCard) => (typeof c.account === "string" ? c.account : c.account?._id) ?? null;

const sudoProvider: CardProvider = {
  id: "sudo", label: "Sudo Africa", wholeDollars: true,
  configured: () => Boolean(env().SUDO_API_KEY),
  async create(db, { holder, usdCents }) {
    if (!holder.sudoCustomerId) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Sudo: please save your details again (your BVN is needed for this card).");
    const ids = await sudoIds(db);
    const card = await sudo<SudoCard>("/cards", {
      method: "POST",
      body: { customerId: holder.sudoCustomerId, fundingSourceId: ids.fundingSourceId, debitAccountId: ids.usdAccountId, type: "virtual", brand: "MasterCard", issuerCountry: "USA", currency: "USD", amount: Math.round(usdCents / 100), status: "active" },
    });
    if (!card?._id) throw new AppError(504, "PROVIDER_UNCLEAR", "Sudo: no card id in the reply");
    return { providerCardId: card._id, providerAccountId: accountOf(card), last4: digits4(card.maskedPan), status: card.status === "active" ? "active" : "pending" };
  },
  async get(_db, c) {
    const card = await sudo<SudoCard>(`/cards/${sid(c)}`);
    const status = sudoStatus(card.status);
    let balanceCents = 0;
    if (status === "active" || status === "frozen") balanceCents = cents((await sudo<{ availableBalance?: number }>(`/cards/${sid(c)}/balance`))?.availableBalance);
    return { status, balanceCents, last4: digits4(card.maskedPan), expiry: card.expiryMonth && card.expiryYear ? `${card.expiryMonth}/${card.expiryYear}` : "", why: card.cancellationReason, accountId: accountOf(card) };
  },
  async fund(db, c, usdCents, { reference }) {
    if (!c.providerAccountId) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Sudo: this card has no account to add money to.");
    const { usdAccountId } = await sudoIds(db);
    const t = await sudo<{ status?: string; responseMessage?: string }>("/accounts/transfer", {
      method: "POST", body: { debitAccountId: usdAccountId, creditAccountId: c.providerAccountId, amount: usdCents / 100, narration: "Card top-up", paymentReference: reference },
    });
    const st = (t?.status ?? "").toLowerCase();
    if (st === "failed" || st === "declined" || st === "reversed") throw new AppError(502, "PAYMENT_PROVIDER_ERROR", `Sudo: ${t?.responseMessage ?? "transfer failed"}`);
    if (st && st !== "completed" && st !== "successful" && st !== "success") throw new AppError(504, "PROVIDER_UNCLEAR", `Sudo: transfer is ${st}`);
  },
  async freeze(_db, c, on) { await sudo<unknown>(`/cards/${sid(c)}`, { method: "PUT", body: { status: on ? "inactive" : "active" } }); },
  async close(db, c) {
    // Cancelling returns whatever is left on the card to our USD settlement account.
    const { usdAccountId } = await sudoIds(db);
    await sudo<unknown>(`/cards/${sid(c)}`, { method: "PUT", body: { status: "canceled", cancellationReason: "lost", creditAccountId: usdAccountId } });
    return { ended: true };
  },
  async transactions(_db, c) {
    const to = new Date(), from = new Date(to.getTime() - 90 * 86_400_000), d = (x: Date) => x.toISOString().slice(0, 10);
    type T = { _id?: string; amount?: number; type?: string; merchant?: { name?: string }; createdAt?: string };
    const rows = await sudo<T[]>(`/cards/${sid(c)}/transactions?page=0&limit=30&fromDate=${d(from)}&toDate=${d(to)}`).catch(() => [] as T[]);
    return (Array.isArray(rows) ? rows : []).map((t) => ({
      id: String(t._id ?? ""), amountCents: Math.round(Math.abs(Number(t.amount ?? 0)) * 100), credit: Number(t.amount ?? 0) > 0,
      what: (t.merchant?.name || "Card transaction").slice(0, 80), status: t.type ?? "", at: t.createdAt ?? null,
    }));
  },
  async secrets(db, c, nameOnCard, holder) {
    const [tok, live] = await Promise.all([sudo<{ token?: string }>(`/cards/${sid(c)}/token`), sudoProvider.get(db, c)]);
    if (!tok?.token) throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "Sudo: couldn't open the card details.");
    return { mode: "secure", token: tok.token, cardId: c.providerCardId, vaultId: sudoVaultId(), script: SUDO_SCRIPT, expiry: live.expiry, nameOnCard,
      address: holder ? [holder.address, holder.city, holder.state].filter(Boolean).join(", ") : "", zip: holder?.postalCode ?? "", balanceCents: live.balanceCents };
  },
};

export const PROVIDERS: Record<ProviderId, CardProvider> = { flutterwave: flw, sudo: sudoProvider };
export const providerOf = (id: string | null | undefined): CardProvider => PROVIDERS[id === "sudo" ? "sudo" : "flutterwave"];
