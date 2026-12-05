/**
 * Virtual dollar cards, issued through Flutterwave's card API (the same account that takes payments).
 *
 * Money: the customer pays Naira from their wallet (hold → card company → capture `revenue:vcard`, or release if the
 * card company says no). The dollars themselves come out of the owner's Flutterwave balance.
 *
 * Card numbers, CVVs and expiry dates are NEVER stored or logged: they are fetched from Flutterwave only when the
 * card's owner asks to see them. We keep the provider's card id and the last 4 digits.
 *
 * If the card company doesn't answer clearly (time-out, 5xx), the operation stays `pending` with the customer's money
 * still on hold, and an admin settles it from /admin/cards after checking the Flutterwave dashboard.
 *
 * Field names follow Flutterwave's v3 docs from memory: check `[vcards]` logs on the first real calls.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { CARD_DEFAULTS, cardQuote, cardRefundKobo, centsLabel, checkHolder, type CardConfig, type HolderInput } from "@/core/vcards";
import { alertAdmins } from "./adminAlerts";
import { readSetting, writeSetting } from "./appSettings";
import { alertCustomer, alertNaira } from "./customerAlerts";
import type { Db } from "./db";
import { cardHolders, users, virtualCardOps, virtualCards } from "./db/schema";
import { AppError, badRequest, notFound } from "./errors";
import { flutterwave } from "./payments";
import { getUsdRateKobo } from "./pricing";
import { open, seal } from "./secretBox";
import { alertSupplierFunds, isOutOfFunds } from "./supplierFunds";
import { creditWallet, linkHold, placeHold, platformWalletId, settleHold, walletIdForUser } from "./wallet";

const KEY = "virtual_cards";
export const getCardConfig = (db: Db) => readSetting<CardConfig>(db, KEY, CARD_DEFAULTS);

export async function saveCardConfig(db: Db, input: Partial<CardConfig>) {
  const cur = await getCardConfig(db);
  const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  const next: CardConfig = {
    markupBps: n(input.markupBps, 0, 5000, cur.markupBps),
    createFeeKobo: n(input.createFeeKobo, 0, 5_000_000, cur.createFeeKobo),
    fundFeeBps: n(input.fundFeeBps, 0, 2000, cur.fundFeeBps),
    refundCutBps: n(input.refundCutBps, 0, 5000, cur.refundCutBps),
    minUsdCents: n(input.minUsdCents, 100, 100_000, cur.minUsdCents),
    maxUsdCents: n(input.maxUsdCents, 100, 1_000_000, cur.maxUsdCents),
    maxCards: n(input.maxCards, 1, 10, cur.maxCards),
    debitCurrency: input.debitCurrency === "NGN" || input.debitCurrency === "USD" ? input.debitCurrency : cur.debitCurrency,
  };
  if (next.maxUsdCents < next.minUsdCents) throw badRequest("The largest amount must be bigger than the smallest.");
  return writeSetting(db, KEY, next);
}

/* ---------------- Flutterwave ---------------- */

type FlwCard = {
  id: string; amount?: string | number; currency?: string; card_pan?: string; masked_pan?: string; cvv?: string; expiration?: string;
  name_on_card?: string; address_1?: string; city?: string; state?: string; zip_code?: string; is_active?: boolean; card_type?: string;
};
type FlwTx = { id?: number; amount?: number; fee?: number; product?: string; gateway_reference_details?: string; reference?: string; response_message?: string; status?: string; narration?: string; indicator?: string; created_at?: string; currency?: string };

/** True when the card company clearly said no (so it's safe to give the money back); false when we can't be sure. */
function definiteNo(e: unknown): boolean {
  if (!(e instanceof AppError) || e.code !== "PAYMENT_PROVIDER_ERROR") return false;
  return !/^Flutterwave:\s*(|Gateway Time-?out|Bad Gateway|Internal Server Error|Service Unavailable)$/i.test(e.message.trim());
}
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Flutterwave:\s*/, "").slice(0, 300);
const cents = (v: unknown) => Math.max(0, Math.round(Number(v ?? 0) * 100));
const last4 = (c: FlwCard) => (c.card_pan ?? c.masked_pan ?? "").replace(/\D/g, "").slice(-4) || null;

/* ---------------- cardholder ---------------- */

export async function getHolder(db: Db, userId: string): Promise<HolderInput | null> {
  const [h] = await db.select({ enc: cardHolders.detailsEnc }).from(cardHolders).where(eq(cardHolders.userId, userId));
  if (!h) return null;
  try { return JSON.parse(open(h.enc)) as HolderInput; } catch { return null; }
}

export async function saveHolder(db: Db, userId: string, input: HolderInput) {
  const r = checkHolder(input);
  if ("error" in r) throw badRequest(r.error);
  const enc = seal(JSON.stringify(r.ok));
  await db.insert(cardHolders).values({ userId, detailsEnc: enc }).onConflictDoUpdate({ target: cardHolders.userId, set: { detailsEnc: enc, updatedAt: new Date() } });
  return { saved: true };
}

/* ---------------- customer ---------------- */

const cardView = (c: typeof virtualCards.$inferSelect) => ({ id: c.id, publicId: c.publicId, last4: c.last4, nameOnCard: c.nameOnCard, currency: c.currency, status: c.status, createdAt: c.createdAt });

export async function cardsOverview(db: Db, userId: string) {
  const [cfg, rateKobo, holder, cards, pending] = await Promise.all([
    getCardConfig(db), getUsdRateKobo(db), getHolder(db, userId),
    db.select().from(virtualCards).where(and(eq(virtualCards.userId, userId), inArray(virtualCards.status, ["pending", "active", "frozen", "closed"]))).orderBy(desc(virtualCards.createdAt)).limit(20),
    db.select({ n: sql<number>`count(*)::int` }).from(virtualCardOps).where(and(eq(virtualCardOps.userId, userId), eq(virtualCardOps.status, "pending"))),
  ]);
  const sample = cardQuote(cfg.minUsdCents, rateKobo, cfg, "fund");
  return {
    available: rateKobo > 0,
    cardRateKobo: "error" in sample ? 0 : sample.cardRateKobo,
    rateKobo, createFeeKobo: cfg.createFeeKobo, fundFeeBps: cfg.fundFeeBps, markupBps: cfg.markupBps, refundCutBps: cfg.refundCutBps,
    minUsdCents: cfg.minUsdCents, maxUsdCents: cfg.maxUsdCents, maxCards: cfg.maxCards,
    hasHolder: Boolean(holder), holderName: holder ? `${holder.firstName} ${holder.lastName}` : null,
    cards: cards.map(cardView), waiting: pending[0]?.n ?? 0,
  };
}

async function myCard(db: Db, userId: string, cardId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(cardId)) throw notFound("Card");
  const [c] = await db.select().from(virtualCards).where(and(eq(virtualCards.id, cardId), eq(virtualCards.userId, userId)));
  if (!c) throw notFound("Card");
  return c;
}

/** Take the customer's Naira on hold and record what we're about to ask the card company for. */
async function begin(db: Db, userId: string, kind: "create" | "fund", usdCents: number, cardId: string | null, nameOnCard: string) {
  const [cfg, rateKobo] = await Promise.all([getCardConfig(db), getUsdRateKobo(db)]);
  const q = cardQuote(usdCents, rateKobo, cfg, kind);
  if ("error" in q) throw badRequest(q.error ?? "That amount isn't allowed.");
  return db.transaction(async (tx) => {
    const wallet = await walletIdForUser(tx, userId); // also the per-customer lock for the checks below
    const holdId = await placeHold(tx, wallet, q.totalKobo, "vcard", { memo: kind === "create" ? `Dollar card: ${centsLabel(usdCents)}` : `Card top-up: ${centsLabel(usdCents)}` });
    const [busy] = await tx.select({ n: sql<number>`count(*)::int` }).from(virtualCardOps).where(and(eq(virtualCardOps.userId, userId), eq(virtualCardOps.status, "pending")));
    if (busy.n > 0) throw badRequest("Your last card request is still being processed. Please wait for it to finish.");
    let id = cardId;
    if (kind === "create") {
      const [open] = await tx.select({ n: sql<number>`count(*)::int` }).from(virtualCards).where(and(eq(virtualCards.userId, userId), inArray(virtualCards.status, ["pending", "active", "frozen"])));
      if (open.n >= cfg.maxCards) throw badRequest(`You can have up to ${cfg.maxCards} cards. Close one to create another.`);
      const [c] = await tx.insert(virtualCards).values({ userId, nameOnCard }).returning({ id: virtualCards.id });
      id = c.id;
    }
    const [op] = await tx.insert(virtualCardOps).values({ cardId: id!, userId, kind, usdCents, amountKobo: q.totalKobo, feeKobo: q.feeKobo, rateKobo: q.cardRateKobo, holdId }).returning();
    await linkHold(tx, holdId, op.id);
    return { op, cardId: id!, cfg, totalKobo: q.totalKobo };
  });
}

/** The card company did it: take the held money as revenue. */
async function finish(db: Db, opId: string, card: { providerCardId?: string; last4?: string | null } = {}) {
  await db.transaction(async (tx) => {
    const [op] = await tx.select().from(virtualCardOps).where(eq(virtualCardOps.id, opId)).for("update");
    if (!op || op.status !== "pending") return;
    if (op.holdId) await settleHold(tx, op.holdId, op.amountKobo, [{ walletId: await platformWalletId(tx), amount: op.amountKobo, kind: "revenue:vcard" }], { refType: "vcard_op", refId: op.id, idempotencyKey: `vcard:${op.id}:settle` });
    await tx.update(virtualCardOps).set({ status: "done", updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
    if (op.kind === "create") await tx.update(virtualCards).set({ status: "active", providerCardId: card.providerCardId ?? null, last4: card.last4 ?? null, updatedAt: new Date() }).where(eq(virtualCards.id, op.cardId));
  });
}

/** The card company said no: give the held money back. */
async function fail(db: Db, opId: string, error: string) {
  await db.transaction(async (tx) => {
    const [op] = await tx.select().from(virtualCardOps).where(eq(virtualCardOps.id, opId)).for("update");
    if (!op || op.status !== "pending") return;
    if (op.holdId) await settleHold(tx, op.holdId, 0, [], { refType: "vcard_op", refId: op.id, idempotencyKey: `vcard:${op.id}:settle` });
    await tx.update(virtualCardOps).set({ status: "failed", error: error.slice(0, 300), updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
    if (op.kind === "create") await tx.update(virtualCards).set({ status: "failed", updatedAt: new Date() }).where(eq(virtualCards.id, op.cardId));
  });
}

/** Shared ending for create / fund when the card company call threw. */
async function onProviderError(db: Db, e: unknown, opId: string, userId: string, totalKobo: number): Promise<never> {
  console.error("[vcards] provider error", reason(e));
  if (definiteNo(e)) {
    await fail(db, opId, reason(e));
    if (isOutOfFunds(reason(e))) {
      await alertSupplierFunds(db, "Flutterwave (cards)", { amountKobo: totalKobo, adminPath: "/admin/cards", customerFacing: "Customers are told dollar cards are temporarily unavailable; nobody is charged." });
      throw new AppError(503, "CARDS_UNAVAILABLE", "Dollar cards are temporarily unavailable. You haven't been charged. Please try again later.");
    }
    throw badRequest(`The card company couldn't do that: ${reason(e)}. You haven't been charged.`);
  }
  alertAdmins(db, "A virtual card request needs checking", [
    "The card company didn't answer clearly, so the customer's money is still on hold.",
    "Check your Flutterwave dashboard, then mark it done or refund it on the Virtual cards page.",
  ], "/admin/cards", { customerId: userId, amountKobo: totalKobo });
  throw new AppError(202, "CARD_PENDING", "We're still confirming this with the card company. Your money is on hold, not taken. We'll email you as soon as it's settled.");
}

export async function createCard(db: Db, userId: string, usdCents: number) {
  const holder = await getHolder(db, userId);
  if (!holder) throw badRequest("Add your details first, so the card can be made in your name.");
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) throw notFound("Account");
  const nameOnCard = `${holder.firstName} ${holder.lastName}`;
  const { op, cardId, cfg, totalKobo } = await begin(db, userId, "create", usdCents, null, nameOnCard);
  let card: FlwCard;
  try {
    card = await flutterwave<FlwCard>("/virtual-cards", {
      method: "POST",
      body: JSON.stringify({
        currency: "USD", amount: usdCents / 100, debit_currency: cfg.debitCurrency, billing_name: nameOnCard,
        first_name: holder.firstName, last_name: holder.lastName, date_of_birth: holder.dob.replace(/-/g, "/"),
        email: u.email, phone: holder.phone, title: holder.title, gender: holder.gender,
      }),
    });
  } catch (e) { return onProviderError(db, e, op.id, userId, totalKobo); }
  if (!card?.id) return onProviderError(db, new Error("no card id in the reply"), op.id, userId, totalKobo);
  await finish(db, op.id, { providerCardId: String(card.id), last4: last4(card) });
  alertCustomer(db, userId, "Your dollar card is ready", [`Your virtual dollar card was created with ${centsLabel(usdCents)} on it. ${alertNaira(totalKobo)} was taken from your wallet.`, "Open Virtual Cards in your account to see the card number."], "cards");
  return { cardId, charged: totalKobo };
}

export async function fundCard(db: Db, userId: string, cardId: string, usdCents: number) {
  const c = await myCard(db, userId, cardId);
  if (c.status !== "active" || !c.providerCardId) throw badRequest(c.status === "frozen" ? "Unfreeze this card before adding money." : "This card can't be topped up.");
  const { op, cfg, totalKobo } = await begin(db, userId, "fund", usdCents, c.id, c.nameOnCard);
  try {
    await flutterwave<unknown>(`/virtual-cards/${encodeURIComponent(c.providerCardId)}/fund`, { method: "POST", body: JSON.stringify({ debit_currency: cfg.debitCurrency, amount: usdCents / 100 }) });
  } catch (e) { return onProviderError(db, e, op.id, userId, totalKobo); }
  await finish(db, op.id);
  return { cardId: c.id, charged: totalKobo };
}

/** The live card from the card company. Never stored, never logged. */
async function liveCard(providerCardId: string) {
  return flutterwave<FlwCard>(`/virtual-cards/${encodeURIComponent(providerCardId)}`);
}

export async function cardBalance(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || c.status === "closed") return { balanceCents: 0 };
  const live = await liveCard(c.providerCardId);
  return { balanceCents: cents(live.amount) };
}

/** Card number, CVV, expiry and billing address, straight from the card company to the card's owner. */
export async function cardDetails(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card has no details to show.");
  const live = await liveCard(c.providerCardId);
  return {
    number: live.card_pan ?? live.masked_pan ?? "", cvv: live.cvv ?? "", expiry: live.expiration ?? "", nameOnCard: live.name_on_card ?? c.nameOnCard,
    address: [live.address_1, live.city, live.state].filter(Boolean).join(", "), zip: live.zip_code ?? "", balanceCents: cents(live.amount), brand: live.card_type ?? "",
  };
}

export async function cardTransactions(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId) return [];
  const to = new Date(), from = new Date(to.getTime() - 90 * 86_400_000);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  const rows = await flutterwave<FlwTx[]>(`/virtual-cards/${encodeURIComponent(c.providerCardId)}/transactions?from=${d(from)}&to=${d(to)}&index=1&size=30`).catch(() => [] as FlwTx[]);
  return (Array.isArray(rows) ? rows : []).map((t) => ({
    id: String(t.id ?? t.reference ?? ""), amountCents: cents(t.amount), credit: /^c/i.test(t.indicator ?? ""),
    what: (t.gateway_reference_details || t.narration || t.product || "Card transaction").slice(0, 80), status: t.status ?? "", at: t.created_at ?? null,
  }));
}

export async function setFrozen(db: Db, userId: string, cardId: string, frozen: boolean) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card can't be changed.");
  if ((c.status === "frozen") === frozen) return cardView(c);
  try { await flutterwave<unknown>(`/virtual-cards/${encodeURIComponent(c.providerCardId)}/status/${frozen ? "block" : "unblock"}`, { method: "PUT" }); }
  catch (e) { throw badRequest(`The card company couldn't do that: ${reason(e)}.`); }
  const [u] = await db.update(virtualCards).set({ status: frozen ? "frozen" : "active", updatedAt: new Date() }).where(eq(virtualCards.id, c.id)).returning();
  return cardView(u);
}

/** Close a card for good: take back what's left on it, pay that into the wallet in Naira, then terminate the card. */
export async function closeCard(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card is already closed.");
  const [busy] = await db.select({ n: sql<number>`count(*)::int` }).from(virtualCardOps).where(and(eq(virtualCardOps.userId, userId), eq(virtualCardOps.status, "pending")));
  if (busy.n > 0) throw badRequest("Your last card request is still being processed. Please wait for it to finish.");
  const [cfg, rateKobo, live] = await Promise.all([getCardConfig(db), getUsdRateKobo(db), liveCard(c.providerCardId).catch((e) => { throw badRequest(`We couldn't reach the card company: ${reason(e)}. Try again shortly.`); })]);
  const left = cents(live.amount);
  const refundKobo = cardRefundKobo(left, rateKobo, cfg);
  const pid = encodeURIComponent(c.providerCardId);
  let opId: string | null = null;
  if (left > 0) {
    const [op] = await db.insert(virtualCardOps).values({ cardId: c.id, userId, kind: "close", usdCents: left, amountKobo: refundKobo, rateKobo }).returning({ id: virtualCardOps.id });
    opId = op.id;
    try { await flutterwave<unknown>(`/virtual-cards/${pid}/withdraw`, { method: "POST", body: JSON.stringify({ amount: left / 100 }) }); }
    catch (e) {
      if (definiteNo(e)) {
        await db.update(virtualCardOps).set({ status: "failed", error: reason(e), updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
        throw badRequest(`The card company couldn't take the money off the card: ${reason(e)}. Nothing was changed.`);
      }
      alertAdmins(db, "A virtual card closure needs checking", ["The card company didn't answer clearly when taking the money off a card being closed.", `Left on the card: ${centsLabel(left)}. Check Flutterwave, then pay the customer back or mark it failed on the Virtual cards page.`], "/admin/cards", { customerId: userId, amountKobo: refundKobo });
      throw new AppError(202, "CARD_PENDING", "We're still confirming this with the card company. We'll email you as soon as it's settled.");
    }
    await payCloseRefund(db, op.id);
  }
  // The money is safe either way; ending the card is best-effort and can be repeated.
  let ended = true;
  try { await flutterwave<unknown>(`/virtual-cards/${pid}/terminate`, { method: "PUT" }); } catch (e) { ended = false; console.error("[vcards] terminate failed", reason(e)); }
  if (ended) await db.update(virtualCards).set({ status: "closed", updatedAt: new Date() }).where(eq(virtualCards.id, c.id));
  return { closed: ended, refundedKobo: opId ? refundKobo : 0, leftCents: left };
}

async function payCloseRefund(db: Db, opId: string) {
  await db.transaction(async (tx) => {
    const [op] = await tx.select().from(virtualCardOps).where(eq(virtualCardOps.id, opId)).for("update");
    if (!op || op.status !== "pending" || op.kind !== "close") return;
    if (op.amountKobo > 0) await creditWallet(tx, await walletIdForUser(tx, op.userId), op.amountKobo, "refund:vcard", { refType: "vcard_op", refId: op.id, memo: `Card closed: ${centsLabel(op.usdCents)} returned`, idempotencyKey: `vcard:${op.id}:refund` });
    await tx.update(virtualCardOps).set({ status: "done", updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
  });
}

/* ---------------- admin ---------------- */

export async function adminCards(db: Db) {
  const [config, rateKobo, cards, waiting, totals] = await Promise.all([
    getCardConfig(db), getUsdRateKobo(db),
    db.select({ id: virtualCards.id, publicId: virtualCards.publicId, last4: virtualCards.last4, nameOnCard: virtualCards.nameOnCard, status: virtualCards.status, createdAt: virtualCards.createdAt, userId: users.id, name: users.name, email: users.email })
      .from(virtualCards).innerJoin(users, eq(users.id, virtualCards.userId)).where(sql`${virtualCards.status} <> 'failed'`).orderBy(desc(virtualCards.createdAt)).limit(100),
    db.select({ id: virtualCardOps.id, kind: virtualCardOps.kind, usdCents: virtualCardOps.usdCents, amountKobo: virtualCardOps.amountKobo, createdAt: virtualCardOps.createdAt, cardPublicId: virtualCards.publicId, last4: virtualCards.last4, userId: users.id, name: users.name, email: users.email })
      .from(virtualCardOps).innerJoin(virtualCards, eq(virtualCards.id, virtualCardOps.cardId)).innerJoin(users, eq(users.id, virtualCardOps.userId))
      .where(eq(virtualCardOps.status, "pending")).orderBy(virtualCardOps.createdAt).limit(100),
    db.select({
      open: sql<number>`(select count(*) from virtual_cards where status in ('active','frozen'))::int`,
      loadedCents: sql<number>`coalesce(sum(usd_cents) filter (where status = 'done' and kind in ('create','fund')), 0)::int`,
      takenKobo: sql<number>`coalesce(sum(amount_kobo) filter (where status = 'done' and kind in ('create','fund')), 0)::bigint`,
      refundedKobo: sql<number>`coalesce(sum(amount_kobo) filter (where status = 'done' and kind = 'close'), 0)::bigint`,
    }).from(virtualCardOps),
  ]);
  return { config, rateKobo, cards, waiting, totals: { open: totals[0].open, loadedCents: totals[0].loadedCents, takenKobo: Number(totals[0].takenKobo), refundedKobo: Number(totals[0].refundedKobo) } };
}

/** Settle an operation the card company never clearly answered, after the admin checked the Flutterwave dashboard. */
export async function adminSettleOp(db: Db, opId: string, outcome: "happened" | "didnt", providerCardId?: string) {
  if (!/^[0-9a-f-]{36}$/i.test(opId)) throw notFound("Request");
  const [op] = await db.select().from(virtualCardOps).where(eq(virtualCardOps.id, opId));
  if (!op || op.status !== "pending") throw badRequest("This request was already settled. Refresh the page.");
  if (op.kind === "close") {
    if (outcome === "happened") await payCloseRefund(db, op.id);
    else await db.update(virtualCardOps).set({ status: "failed", error: "Admin: the money never left the card", updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
  } else if (outcome === "didnt") {
    await fail(db, op.id, "Admin: the card company never did it");
  } else {
    if (op.kind === "create") {
      const pid = providerCardId?.trim();
      if (!pid) throw badRequest("Paste the card's ID from your Flutterwave dashboard, so the customer can use it.");
      const live = await liveCard(pid).catch((e) => { throw badRequest(`Flutterwave doesn't recognise that card ID: ${reason(e)}`); });
      await finish(db, op.id, { providerCardId: pid, last4: last4(live) });
    } else await finish(db, op.id);
  }
  alertCustomer(db, op.userId, "Your card request is settled", [outcome === "happened"
    ? (op.kind === "close" ? `Your card was closed and ${alertNaira(op.amountKobo)} is back in your wallet.` : "Your card request went through. Open Virtual Cards in your account to see it.")
    : (op.kind === "close" ? "We couldn't close your card. It is unchanged; please try again." : `Your card request didn't go through, so ${alertNaira(op.amountKobo)} is back in your wallet.`)], "cards");
  return { ok: true };
}
