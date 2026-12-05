/**
 * Virtual dollar cards, issued through a card company (Flutterwave or Sudo Africa: src/server/cardProviders.ts).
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
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { CARD_DEFAULTS, cardQuote, cardRefundKobo, centsLabel, checkHolder, validBvn, type CardConfig, type HolderInput } from "@/core/vcards";
import { alertAdmins } from "./adminAlerts";
import { readSetting, writeSetting } from "./appSettings";
import { PROVIDERS, definiteNo, providerOf, providerReason as reason, sudoCreateCustomer, sudoUsdBalanceCents, type CardRef, type StoredHolder } from "./cardProviders";
import { alertCustomer, alertNaira } from "./customerAlerts";
import type { Db } from "./db";
import { cardHolders, users, virtualCardOps, virtualCards } from "./db/schema";
import { AppError, badRequest, notFound } from "./errors";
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
    provider: input.provider === "sudo" || input.provider === "flutterwave" ? input.provider : cur.provider,
  };
  if (next.maxUsdCents < next.minUsdCents) throw badRequest("The largest amount must be bigger than the smallest.");
  return writeSetting(db, KEY, next);
}

const ref = (c: { providerCardId: string | null; providerAccountId: string | null }): CardRef => ({ providerCardId: c.providerCardId ?? "", providerAccountId: c.providerAccountId });

/* ---------------- cardholder ---------------- */

export async function getHolder(db: Db, userId: string): Promise<StoredHolder | null> {
  const [h] = await db.select({ enc: cardHolders.detailsEnc }).from(cardHolders).where(eq(cardHolders.userId, userId));
  if (!h) return null;
  try { return JSON.parse(open(h.enc)) as StoredHolder; } catch { return null; }
}

/** Is this cardholder ready for the card company new cards are made with? */
const holderReady = (h: StoredHolder | null, provider: CardConfig["provider"]) => Boolean(h && (provider !== "sudo" || h.sudoCustomerId));

export async function saveHolder(db: Db, userId: string, input: HolderInput & { bvn?: string }) {
  const cfg = await getCardConfig(db);
  const full = cfg.provider === "sudo";
  const r = checkHolder(input, new Date(), full);
  if ("error" in r) throw badRequest(r.error ?? "Check your details.");
  let stored: StoredHolder = r.ok;
  if (full) {
    // Sudo's card partner verifies the customer by BVN. We pass it on once and never keep it.
    const bvn = (input.bvn ?? "").replace(/\s/g, "");
    if (!validBvn(bvn)) throw badRequest("Enter your 11-digit BVN. The card company uses it to confirm it's you; we don't keep it.");
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
    if (!u) throw notFound("Account");
    try { stored = { ...r.ok, sudoCustomerId: await sudoCreateCustomer({ ...r.ok, bvn }, u.email) }; }
    catch (e) {
      console.error("[vcards] sudo customer", reason(e));
      throw badRequest(definiteNo(e) ? `The card company couldn't accept those details: ${reason(e)}` : "We couldn't reach the card company. Please try again in a minute.");
    }
  }
  const enc = seal(JSON.stringify(stored));
  await db.insert(cardHolders).values({ userId, detailsEnc: enc }).onConflictDoUpdate({ target: cardHolders.userId, set: { detailsEnc: enc, updatedAt: new Date() } });
  return { saved: true };
}

/* ---------------- customer ---------------- */

const cardView = (c: typeof virtualCards.$inferSelect) => ({ id: c.id, publicId: c.publicId, last4: c.last4, nameOnCard: c.nameOnCard, currency: c.currency, status: c.status, createdAt: c.createdAt });

export async function cardsOverview(db: Db, userId: string) {
  await refreshPendingCards(db, userId).catch((e) => console.error("[vcards] refresh", reason(e)));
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
    provider: cfg.provider, needsBvn: cfg.provider === "sudo", wholeDollars: providerOf(cfg.provider).wholeDollars,
    hasHolder: holderReady(holder, cfg.provider), holderName: holder ? `${holder.firstName} ${holder.lastName}` : null,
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
async function begin(db: Db, userId: string, kind: "create" | "fund", usdCents: number, cardId: string | null, nameOnCard: string, provider: CardConfig["provider"] = "flutterwave") {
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
      const [c] = await tx.insert(virtualCards).values({ userId, nameOnCard, provider }).returning({ id: virtualCards.id });
      id = c.id;
    }
    const [op] = await tx.insert(virtualCardOps).values({ cardId: id!, userId, kind, usdCents, amountKobo: q.totalKobo, feeKobo: q.feeKobo, rateKobo: q.cardRateKobo, holdId }).returning();
    await linkHold(tx, holdId, op.id);
    return { op, cardId: id!, cfg, totalKobo: q.totalKobo };
  });
}

/** The card company did it: take the held money as revenue. */
async function finish(db: Db, opId: string, card: { providerCardId?: string; providerAccountId?: string | null; last4?: string | null } = {}) {
  await db.transaction(async (tx) => {
    const [op] = await tx.select().from(virtualCardOps).where(eq(virtualCardOps.id, opId)).for("update");
    if (!op || op.status !== "pending") return;
    if (op.holdId) await settleHold(tx, op.holdId, op.amountKobo, [{ walletId: await platformWalletId(tx), amount: op.amountKobo, kind: "revenue:vcard" }], { refType: "vcard_op", refId: op.id, idempotencyKey: `vcard:${op.id}:settle` });
    await tx.update(virtualCardOps).set({ status: "done", updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
    if (op.kind === "create") await tx.update(virtualCards).set({ status: "active", updatedAt: new Date(), ...(card.providerCardId ? { providerCardId: card.providerCardId } : {}), ...(card.providerAccountId ? { providerAccountId: card.providerAccountId } : {}), ...(card.last4 ? { last4: card.last4 } : {}) }).where(eq(virtualCards.id, op.cardId));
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
async function onProviderError(db: Db, e: unknown, opId: string, userId: string, totalKobo: number, label = "Flutterwave"): Promise<never> {
  console.error("[vcards] provider error", reason(e));
  if (definiteNo(e)) {
    await fail(db, opId, reason(e));
    if (isOutOfFunds(reason(e))) {
      await alertSupplierFunds(db, `${label} (cards)`, { amountKobo: totalKobo, adminPath: "/admin/cards", customerFacing: "Customers are told dollar cards are temporarily unavailable; nobody is charged." });
      throw new AppError(503, "CARDS_UNAVAILABLE", "Dollar cards are temporarily unavailable. You haven't been charged. Please try again later.");
    }
    throw badRequest(`The card company couldn't do that: ${reason(e)}. You haven't been charged.`);
  }
  alertAdmins(db, "A virtual card request needs checking", [
    "The card company didn't answer clearly, so the customer's money is still on hold.",
    `Check your ${label} dashboard, then mark it done or refund it on the Virtual cards page.`,
  ], "/admin/cards", { customerId: userId, amountKobo: totalKobo });
  throw new AppError(202, "CARD_PENDING", "We're still confirming this with the card company. Your money is on hold, not taken. We'll email you as soon as it's settled.");
}

export async function createCard(db: Db, userId: string, usdCents: number) {
  const cfg = await getCardConfig(db);
  const provider = providerOf(cfg.provider);
  const holder = await getHolder(db, userId);
  if (!holder || !holderReady(holder, cfg.provider)) throw badRequest("Add your details first, so the card can be made in your name.");
  if (provider.wholeDollars && usdCents % 100 !== 0) throw badRequest("Enter a whole number of dollars for a new card, like 20 (no cents).");
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) throw notFound("Account");
  const nameOnCard = `${holder.firstName} ${holder.lastName}`;
  const { op, cardId, totalKobo } = await begin(db, userId, "create", usdCents, null, nameOnCard, provider.id);
  let made: Awaited<ReturnType<typeof provider.create>>;
  try { made = await provider.create(db, { holder, email: u.email, usdCents, debitCurrency: cfg.debitCurrency }); }
  catch (e) { return onProviderError(db, e, op.id, userId, totalKobo, provider.label); }
  if (made.status === "pending") {
    // The card company is still verifying the customer. Keep the money on hold; refreshPendingCards settles it either way.
    await db.update(virtualCards).set({ providerCardId: made.providerCardId, providerAccountId: made.providerAccountId, last4: made.last4, updatedAt: new Date() }).where(eq(virtualCards.id, cardId));
    return { cardId, charged: totalKobo, pending: true };
  }
  await finish(db, op.id, made);
  alertCustomer(db, userId, "Your dollar card is ready", [`Your virtual dollar card was created with ${centsLabel(usdCents)} on it. ${alertNaira(totalKobo)} was taken from your wallet.`, "Open Virtual Cards in your account to see the card number."], "cards");
  return { cardId, charged: totalKobo, pending: false };
}

/**
 * Cards the card company was still verifying: ask again. Verified → take the held money and tell the customer;
 * refused → give the money back with the reason. Called when a customer opens their cards and from the cron.
 */
export async function refreshPendingCards(db: Db, userId?: string) {
  const rows = await db.select({ op: virtualCardOps, card: virtualCards }).from(virtualCardOps).innerJoin(virtualCards, eq(virtualCards.id, virtualCardOps.cardId))
    .where(and(eq(virtualCardOps.status, "pending"), eq(virtualCardOps.kind, "create"), isNotNull(virtualCards.providerCardId), ...(userId ? [eq(virtualCardOps.userId, userId)] : []))).limit(userId ? 5 : 50);
  let settled = 0;
  for (const { op, card } of rows) {
    try {
      const live = await providerOf(card.provider).get(db, ref(card));
      if (live.status === "active" || live.status === "frozen") {
        await finish(db, op.id, { last4: live.last4, providerAccountId: live.accountId });
        alertCustomer(db, op.userId, "Your dollar card is ready", [`Your virtual dollar card passed the card company's checks and has ${centsLabel(op.usdCents)} on it. ${alertNaira(op.amountKobo)} was taken from your wallet.`, "Open Virtual Cards in your account to see the card number."], "cards");
        settled++;
      } else if (live.status === "closed") {
        await fail(db, op.id, live.why || "The card company couldn't verify your details");
        alertCustomer(db, op.userId, "We couldn't create your dollar card", [`The card company couldn't verify your details${live.why ? `: ${live.why}` : ""}.`, `${alertNaira(op.amountKobo)} is back in your wallet. Check your details (name, date of birth, BVN) under Virtual Cards and try again.`], "cards");
        settled++;
      }
    } catch (e) { console.error("[vcards] pending check", reason(e)); }
  }
  return { checked: rows.length, settled };
}

export async function fundCard(db: Db, userId: string, cardId: string, usdCents: number) {
  const c = await myCard(db, userId, cardId);
  if (c.status !== "active" || !c.providerCardId) throw badRequest(c.status === "frozen" ? "Unfreeze this card before adding money." : "This card can't be topped up.");
  const provider = providerOf(c.provider);
  const { op, cfg, totalKobo } = await begin(db, userId, "fund", usdCents, c.id, c.nameOnCard);
  try { await provider.fund(db, ref(c), usdCents, { debitCurrency: cfg.debitCurrency, reference: `ap-${op.id}` }); }
  catch (e) { return onProviderError(db, e, op.id, userId, totalKobo, provider.label); }
  await finish(db, op.id);
  return { cardId: c.id, charged: totalKobo };
}

export async function cardBalance(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) return { balanceCents: 0 };
  const live = await providerOf(c.provider).get(db, ref(c));
  return { balanceCents: live.balanceCents };
}

/**
 * What the card's owner needs to pay with it. Flutterwave: the number and CVV pass through us on their way to the
 * owner (never stored or logged). Sudo: we only hand over a short-lived token; the number is drawn in the customer's
 * browser by Sudo's secure frame and never reaches our server.
 */
export async function cardDetails(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card has no details to show.");
  return providerOf(c.provider).secrets(db, ref(c), c.nameOnCard, await getHolder(db, userId));
}

export async function cardTransactions(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId) return [];
  return providerOf(c.provider).transactions(db, ref(c));
}

export async function setFrozen(db: Db, userId: string, cardId: string, frozen: boolean) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card can't be changed.");
  if ((c.status === "frozen") === frozen) return cardView(c);
  try { await providerOf(c.provider).freeze(db, ref(c), frozen); }
  catch (e) { throw badRequest(`The card company couldn't do that: ${reason(e)}.`); }
  const [u] = await db.update(virtualCards).set({ status: frozen ? "frozen" : "active", updatedAt: new Date() }).where(eq(virtualCards.id, c.id)).returning();
  return cardView(u);
}

/** Close a card for good: what's left on it comes off, is paid into the wallet in Naira, and the card is ended. */
export async function closeCard(db: Db, userId: string, cardId: string) {
  const c = await myCard(db, userId, cardId);
  if (!c.providerCardId || (c.status !== "active" && c.status !== "frozen")) throw badRequest("This card is already closed.");
  const provider = providerOf(c.provider);
  const [busy] = await db.select({ n: sql<number>`count(*)::int` }).from(virtualCardOps).where(and(eq(virtualCardOps.userId, userId), eq(virtualCardOps.status, "pending")));
  if (busy.n > 0) throw badRequest("Your last card request is still being processed. Please wait for it to finish.");
  const [cfg, rateKobo, live] = await Promise.all([getCardConfig(db), getUsdRateKobo(db), provider.get(db, ref(c)).catch((e) => { throw badRequest(`We couldn't reach the card company: ${reason(e)}. Try again shortly.`); })]);
  const left = live.balanceCents;
  const refundKobo = cardRefundKobo(left, rateKobo, cfg);
  const [op] = await db.insert(virtualCardOps).values({ cardId: c.id, userId, kind: "close", usdCents: left, amountKobo: refundKobo, rateKobo }).returning({ id: virtualCardOps.id });
  let ended: boolean;
  try { ended = (await provider.close(db, ref(c), left)).ended; }
  catch (e) {
    if (definiteNo(e)) {
      await db.update(virtualCardOps).set({ status: "failed", error: reason(e), updatedAt: new Date() }).where(eq(virtualCardOps.id, op.id));
      throw badRequest(`The card company couldn't close the card: ${reason(e)}. Nothing was changed.`);
    }
    alertAdmins(db, "A virtual card closure needs checking", [`${provider.label} didn't answer clearly when a card was being closed.`, `Left on the card: ${centsLabel(left)}. Check ${provider.label}, then pay the customer back or mark it failed on the Virtual cards page.`], "/admin/cards", { customerId: userId, amountKobo: refundKobo });
    throw new AppError(202, "CARD_PENDING", "We're still confirming this with the card company. We'll email you as soon as it's settled.");
  }
  await payCloseRefund(db, op.id);
  if (ended) await db.update(virtualCards).set({ status: "closed", updatedAt: new Date() }).where(eq(virtualCards.id, c.id));
  return { closed: ended, refundedKobo: left > 0 ? refundKobo : 0, leftCents: left };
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
  await refreshPendingCards(db).catch((e) => console.error("[vcards] refresh", reason(e)));
  const sudoInfo = PROVIDERS.sudo.configured()
    ? await sudoUsdBalanceCents(db).then((c) => ({ configured: true, usdBalanceCents: c as number | null, error: null as string | null })).catch((e) => ({ configured: true, usdBalanceCents: null, error: reason(e) }))
    : { configured: false, usdBalanceCents: null, error: null };
  const [config, rateKobo, cards, waiting, totals] = await Promise.all([
    getCardConfig(db), getUsdRateKobo(db),
    db.select({ id: virtualCards.id, publicId: virtualCards.publicId, provider: virtualCards.provider, last4: virtualCards.last4, nameOnCard: virtualCards.nameOnCard, status: virtualCards.status, createdAt: virtualCards.createdAt, userId: users.id, name: users.name, email: users.email })
      .from(virtualCards).innerJoin(users, eq(users.id, virtualCards.userId)).where(sql`${virtualCards.status} <> 'failed'`).orderBy(desc(virtualCards.createdAt)).limit(100),
    db.select({ id: virtualCardOps.id, kind: virtualCardOps.kind, provider: virtualCards.provider, verifying: sql<boolean>`${virtualCardOps.kind} = 'create' and ${virtualCards.providerCardId} is not null`, usdCents: virtualCardOps.usdCents, amountKobo: virtualCardOps.amountKobo, createdAt: virtualCardOps.createdAt, cardPublicId: virtualCards.publicId, last4: virtualCards.last4, userId: users.id, name: users.name, email: users.email })
      .from(virtualCardOps).innerJoin(virtualCards, eq(virtualCards.id, virtualCardOps.cardId)).innerJoin(users, eq(users.id, virtualCardOps.userId))
      .where(eq(virtualCardOps.status, "pending")).orderBy(virtualCardOps.createdAt).limit(100),
    db.select({
      open: sql<number>`(select count(*) from virtual_cards where status in ('active','frozen'))::int`,
      loadedCents: sql<number>`coalesce(sum(usd_cents) filter (where status = 'done' and kind in ('create','fund')), 0)::int`,
      takenKobo: sql<number>`coalesce(sum(amount_kobo) filter (where status = 'done' and kind in ('create','fund')), 0)::bigint`,
      refundedKobo: sql<number>`coalesce(sum(amount_kobo) filter (where status = 'done' and kind = 'close'), 0)::bigint`,
    }).from(virtualCardOps),
  ]);
  return { config, rateKobo, cards, waiting, providers: { flutterwave: { configured: PROVIDERS.flutterwave.configured() }, sudo: sudoInfo }, totals: { open: totals[0].open, loadedCents: totals[0].loadedCents, takenKobo: Number(totals[0].takenKobo), refundedKobo: Number(totals[0].refundedKobo) } };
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
      const [card] = await db.select().from(virtualCards).where(eq(virtualCards.id, op.cardId));
      const pid = providerCardId?.trim() || card?.providerCardId;
      if (!pid || !card) throw badRequest("Paste the card's ID from the card company's dashboard, so the customer can use it.");
      const live = await providerOf(card.provider).get(db, { providerCardId: pid, providerAccountId: card.providerAccountId }).catch((e) => { throw badRequest(`The card company doesn't recognise that card ID: ${reason(e)}`); });
      await finish(db, op.id, { providerCardId: pid, providerAccountId: live.accountId, last4: live.last4 });
    } else await finish(db, op.id);
  }
  alertCustomer(db, op.userId, "Your card request is settled", [outcome === "happened"
    ? (op.kind === "close" ? `Your card was closed and ${alertNaira(op.amountKobo)} is back in your wallet.` : "Your card request went through. Open Virtual Cards in your account to see it.")
    : (op.kind === "close" ? "We couldn't close your card. It is unchanged; please try again." : `Your card request didn't go through, so ${alertNaira(op.amountKobo)} is back in your wallet.`)], "cards");
  return { ok: true };
}
