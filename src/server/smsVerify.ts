/**
 * "Get Verification Code": rent a one-time number from TextVerified, show the SMS code.
 * Pay-on-delivery: the price is held when the number is rented, captured when a code
 * arrives, and released (refunded) if no code comes or the customer cancels.
 */
import { rateLimit } from "./rateLimit";
import { and, asc, desc, eq, ilike, inArray, notInArray, or, sql } from "drizzle-orm";
import { extractCode, outcomeFor, sellPriceKobo, serviceLabel, usdToMilli } from "@/core/smsVerify";
import type { Db, DbOrTx } from "./db";
import { appSettings, smsServices, smsVerifications, users } from "./db/schema";
import { AppError, badRequest, notFound } from "./errors";
import { getUsdRateKobo } from "./pricing";
import { TextVerified, textVerifiedConfigured } from "./textverified";
import { bestOffers, countryLabel, countryOffers, fiveSimOutcome, type FiveSimOffer, type FiveSimPrices } from "@/core/fivesim";
import { FiveSim, FiveSimError, fiveSimConfigured } from "./fivesim";
import { alertSupplierFunds, isOutOfFunds } from "./supplierFunds";
import { linkHold, placeHold, platformWalletId, settleHold, walletIdForUser } from "./wallet";

/**
 * Second supplier (5sim): numbers from many countries, used only for the apps listed in `routes`
 * (our app name → 5sim product). Only offers whose delivery rate is at least `minRate` % are sold.
 */
export type FiveSimConfig = { enabled: boolean; minRate: number; markupBps: number; routes: Record<string, string> };
export type VerifyConfig = { markupBps: number; enabled: boolean; syncedAt: string | null; fivesim: FiveSimConfig };
const DEFAULT_FIVESIM: FiveSimConfig = { enabled: false, minRate: 30, markupBps: 10_000, routes: { telegram: "telegram" } };
const DEFAULT_CONFIG: VerifyConfig = { markupBps: 30_000, enabled: true, syncedAt: null, fivesim: DEFAULT_FIVESIM };
const PRICE_TTL_MS = 15 * 60_000;
const SYNC_EVERY_MS = 24 * 3600_000;

/** Shown first in the list. Matched against the provider's service names. */
const POPULAR = ["whatsapp", "telegram", "google", "gmail", "facebook", "instagram", "tiktok", "twitter", "x", "snapchat", "discord", "microsoft", "apple", "amazon", "paypal", "uber", "tinder", "linkedin", "signal", "openai", "chatgpt", "yahoo"];

export async function getVerifyConfig(db: DbOrTx): Promise<VerifyConfig> {
  const [r] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, "sms_verify"));
  const v = (r?.value as Partial<VerifyConfig>) ?? {};
  return { ...DEFAULT_CONFIG, ...v, fivesim: { ...DEFAULT_FIVESIM, ...(v.fivesim ?? {}) } };
}

async function saveVerifyConfig(db: DbOrTx, cfg: VerifyConfig) {
  await db.insert(appSettings).values({ key: "sms_verify", value: cfg })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: cfg, updatedAt: new Date() } });
}

export async function updateVerifyConfig(db: Db, input: { markupBps?: number; enabled?: boolean; fivesim?: Partial<FiveSimConfig> }) {
  const cfg = await getVerifyConfig(db);
  const badMarkup = (n: number | undefined) => n !== undefined && (!Number.isInteger(n) || n < 0 || n > 100_000);
  if (badMarkup(input.markupBps) || badMarkup(input.fivesim?.markupBps)) throw badRequest("Markup must be between 0% and 1000%.");
  const f = input.fivesim;
  if (f?.minRate !== undefined && !(f.minRate >= 1 && f.minRate <= 100)) throw badRequest("The delivery rate must be between 1% and 100%.");
  if (f?.routes && Object.keys(f.routes).length > 50) throw badRequest("At most 50 apps can use the second supplier.");
  if (f?.enabled && !fiveSimConfigured()) throw badRequest("Add FIVESIM_API_KEY in Vercel first, then redeploy.");
  const next = { ...cfg, ...input, fivesim: { ...cfg.fivesim, ...(f ?? {}) } };
  await saveVerifyConfig(db, next);
  // Cached sell prices depend on the markup; they are computed on read, so nothing else to update.
  return next;
}

/** Pull the provider's service list (names only; prices are fetched when a customer opens one). */
export async function syncSmsServices(db: Db) {
  type Raw = { serviceName: string; capability?: string; description?: string; refundability?: string };
  // SMS-capable, refundable (we refund customers when no code comes), and not the free-text "service not listed".
  const pick = (list: Raw[]) => {
    const out = new Map<string, string>();
    for (const s of list) {
      const name = s.serviceName.trim();
      if (!name || /^servicenotlisted/i.test(name)) continue;
      if (s.capability && !/sms/i.test(s.capability)) continue;
      if (s.refundability && /non/i.test(s.refundability)) continue;
      const label = (s.description ?? "").trim();
      if (!out.has(name) || (label && label !== name)) out.set(name, label && label !== name ? label.slice(0, 80) : out.get(name) ?? "");
    }
    return out;
  };
  let found = pick(await TextVerified.services("mobile"));
  if (found.size === 0) found = pick(await TextVerified.services());
  const names = [...found.keys()];
  if (names.length === 0) throw new AppError(502, "PROVIDER_ERROR", "The provider returned no services.");
  const now = new Date();
  await db.transaction(async (tx) => {
    for (let i = 0; i < names.length; i += 500) {
      await tx.insert(smsServices).values(names.slice(i, i + 500).map((name) => ({ name, label: found.get(name) || null, seenAt: now })))
        .onConflictDoUpdate({ target: smsServices.name, set: { seenAt: now, label: sql`excluded.label` }, setWhere: sql`${smsServices.label} IS DISTINCT FROM excluded.label` }); // unchanged rows are left alone
    }
    await tx.delete(smsServices).where(notInArray(smsServices.name, names));
  });
  const cfg = await getVerifyConfig(db);
  await saveVerifyConfig(db, { ...cfg, syncedAt: now.toISOString() });
  return { services: names.length };
}

async function ensureSynced(db: Db) {
  const cfg = await getVerifyConfig(db);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(smsServices);
  if (n === 0 || !cfg.syncedAt || Date.now() - Date.parse(cfg.syncedAt) > SYNC_EVERY_MS) {
    await syncSmsServices(db).catch((e) => { if (n === 0) throw e; console.error("[verify] sync failed", e); });
  }
}

function assertOpen(cfg: VerifyConfig) {
  if (!textVerifiedConfigured()) throw new AppError(503, "NOT_CONFIGURED", "Verification codes aren't available yet. Please check back soon.");
  if (!cfg.enabled) throw new AppError(503, "PAUSED", "Verification codes are paused right now. Please check back soon.");
}

/* ---------- Second supplier (5sim) ---------- */

const FS_PRICE_TTL_MS = 90_000;
const fsPrices = new Map<string, { at: number; prices: FiveSimPrices }>();
let fsCountries: { at: number; names: Record<string, string> } | null = null;

/** The 5sim product for one of our apps, or null when that app stays with TextVerified. */
function fiveSimProduct(cfg: VerifyConfig, name: string): string | null {
  if (!cfg.fivesim.enabled || !fiveSimConfigured()) return null;
  return cfg.fivesim.routes[name.toLowerCase()] ?? null;
}

async function fiveSimPrices(product: string, fresh = false): Promise<FiveSimPrices> {
  const hit = fsPrices.get(product);
  if (hit && !fresh && Date.now() - hit.at < FS_PRICE_TTL_MS) return hit.prices;
  const prices = await FiveSim.prices(product);
  fsPrices.set(product, { at: Date.now(), prices });
  return prices;
}

async function fiveSimCountryNames(): Promise<Record<string, string>> {
  if (fsCountries && Date.now() - fsCountries.at < 24 * 3600_000) return fsCountries.names;
  const names = await FiveSim.countries().catch((e) => { console.error("[5sim] countries", (e as Error).message); return fsCountries?.names ?? {}; });
  if (Object.keys(names).length) fsCountries = { at: Date.now(), names };
  return names;
}

/** Customer price for a 5sim number: cost + the 5sim markup, and never below the app's fixed price. */
function fiveSimSellKobo(o: FiveSimOffer, rateKobo: number, cfg: VerifyConfig, fixedKobo: number | null) {
  const p = sellPriceKobo(usdToMilli(o.costUsd), rateKobo, cfg.fivesim.markupBps);
  return p ? Math.max(p, fixedKobo ?? 0) : 0;
}

/** Countries a customer can pick for this app (best delivery rate first), or [] when the app isn't on 5sim / nothing passes. */
async function fiveSimChoices(db: Db, cfg: VerifyConfig, name: string, fixedKobo: number | null) {
  const product = fiveSimProduct(cfg, name);
  if (!product) return [];
  const rate = await getUsdRateKobo(db);
  if (!rate) return [];
  try {
    const [prices, names] = await Promise.all([fiveSimPrices(product), fiveSimCountryNames()]);
    return bestOffers(prices, cfg.fivesim.minRate)
      .map((o) => ({ country: o.country, label: countryLabel(o.country, names[o.country]), priceKobo: fiveSimSellKobo(o, rate, cfg, fixedKobo), rate: Math.round(o.rate), costMilli: usdToMilli(o.costUsd) }))
      .filter((c) => c.priceKobo > 0);
  } catch (e) {
    console.error("[5sim] prices", (e as Error).message); // fall back to the first supplier
    return [];
  }
}

/** Services customers can pick, popular first. Price shows when it's been looked up recently. */
export async function listSmsServices(db: Db, q?: string) {
  const cfg = await getVerifyConfig(db);
  assertOpen(cfg);
  await ensureSynced(db);
  const rate = await getUsdRateKobo(db);
  const filters = [eq(smsServices.hidden, false)];
  if (q && q.trim().length >= 1) {
    const like = `%${q.trim().replace(/[%_\\]/g, "\\$&").replace(/\s+/g, "%")}%`;
    filters.push(or(ilike(smsServices.name, like), ilike(smsServices.label, like))!);
  }
  const rows = await db.select().from(smsServices).where(and(...filters)).orderBy(asc(smsServices.name));
  const rank = (n: string) => { const i = POPULAR.indexOf(n.toLowerCase()); return i === -1 ? 999 : i; };
  rows.sort((a, b) => rank(a.name) - rank(b.name) || (a.label || a.name).localeCompare(b.label || b.name, "en", { sensitivity: "base" }));
  return rows.map((r) => ({
    name: r.name,
    label: r.label || serviceLabel(r.name),
    popular: rank(r.name) < 999,
    fixed: Boolean(r.fixedPriceKobo),
    priceKobo: r.fixedPriceKobo ? r.fixedPriceKobo : r.costUsdMilli && r.pricedAt && Date.now() - r.pricedAt.getTime() < 6 * 3600_000 ? sellPriceKobo(r.costUsdMilli, rate, cfg.markupBps) : null,
  }));
}

/** Current price for one service (fresh from the provider every 15 minutes). */
export async function quoteSmsService(db: Db, name: string) {
  const cfg = await getVerifyConfig(db);
  assertOpen(cfg);
  const [s] = await db.select().from(smsServices).where(eq(smsServices.name, name));
  if (!s || s.hidden) throw notFound("Service");
  // Apps on the second supplier: the customer picks a country; the first one has the best delivery rate.
  const countries = await fiveSimChoices(db, cfg, name, s.fixedPriceKobo);
  if (countries.length) {
    return { name, label: s.label || serviceLabel(name), priceKobo: countries[0].priceKobo, costMilli: countries[0].costMilli, fixed: false, countries };
  }
  let costMilli = s.costUsdMilli;
  if (!costMilli || !s.pricedAt || Date.now() - s.pricedAt.getTime() > PRICE_TTL_MS) {
    const p = await TextVerified.price(name);
    costMilli = usdToMilli(Number(p.price));
    await db.update(smsServices).set({ costUsdMilli: costMilli, pricedAt: new Date() }).where(eq(smsServices.name, name));
  }
  const rate = await getUsdRateKobo(db);
  if (!rate && !s.fixedPriceKobo) throw new AppError(503, "NO_RATE", "Prices are being updated. Please try again in a few minutes.");
  const priceKobo = s.fixedPriceKobo || sellPriceKobo(costMilli, rate, cfg.markupBps);
  return { name, label: s.label || serviceLabel(name), priceKobo, costMilli, fixed: Boolean(s.fixedPriceKobo), countries: [] as Awaited<ReturnType<typeof fiveSimChoices>> };
}

/** Rent a number. `expectedKobo` is the price the customer saw; if it moved, they confirm again. */
export async function startVerification(db: Db, userId: string, name: string, expectedKobo: number, country?: string) {
  const [busy] = await db.select({ id: smsVerifications.id }).from(smsVerifications)
    .where(and(eq(smsVerifications.userId, userId), eq(smsVerifications.status, "pending"))).limit(1);
  if (busy) throw badRequest("You already have a number waiting for a code. Finish or cancel it first.");
  if (country) return startFiveSim(db, userId, name, expectedKobo, country);
  const q = await quoteSmsService(db, name);
  // The app moved to the second supplier since the customer opened it: they pick a country first.
  if (q.countries.length) throw new AppError(409, "PRICE_CHANGED", "The price just changed. Check the new price and try again.", { priceKobo: q.priceKobo });
  if (q.priceKobo !== expectedKobo) {
    throw new AppError(409, "PRICE_CHANGED", "The price just changed. Check the new price and try again.", { priceKobo: q.priceKobo });
  }
  const [v] = await db.transaction(async (tx) => {
    const wallet = await walletIdForUser(tx, userId);
    const holdId = await placeHold(tx, wallet, q.priceKobo, "sms_verify", { memo: `Verification code: ${q.label}` });
    const row = await tx.insert(smsVerifications).values({ userId, serviceName: name, label: q.label, priceKobo: q.priceKobo, costUsdMilli: q.costMilli, holdId }).returning();
    await linkHold(tx, holdId, row[0].id);
    return row;
  });
  try {
    // maxPrice protects us: if the provider's price rose since the quote, it refuses instead of charging more.
    const r = await TextVerified.create(name, q.costMilli / 1000);
    const [u] = await db.update(smsVerifications)
      .set({ providerId: r.id, number: r.number, endsAt: r.endsAt ? new Date(r.endsAt) : null, updatedAt: new Date() })
      .where(eq(smsVerifications.id, v.id)).returning();
    return present(u);
  } catch (e) {
    await finish(db, v.id, "failed");
    if (isOutOfFunds((e as Error).message)) {
      await alertSupplierFunds(db, "TextVerified", { customerFacing: "A customer couldn't get a verification number (they were not charged). Verification codes stay unavailable until you top up.", adminPath: "/admin/verify" });
      throw new AppError(503, "PROVIDER_ERROR", "Verification numbers are temporarily unavailable. You have not been charged. Please try again in a little while.");
    }
    if (e instanceof AppError && e.code === "PROVIDER_ERROR") {
      throw new AppError(502, "PROVIDER_ERROR", "No number is available for that service right now. You have not been charged. Please try again shortly.");
    }
    throw e;
  }
}

/** Rent a number from the second supplier (5sim) in the country the customer picked. */
async function startFiveSim(db: Db, userId: string, name: string, expectedKobo: number, country: string) {
  const cfg = await getVerifyConfig(db);
  assertOpen(cfg);
  const [s] = await db.select().from(smsServices).where(eq(smsServices.name, name));
  if (!s || s.hidden) throw notFound("Service");
  const product = fiveSimProduct(cfg, name);
  const rate = await getUsdRateKobo(db);
  const none = new AppError(409, "PRICE_CHANGED", "That country just ran out of numbers. Pick another one and try again.");
  if (!product || !rate) throw none;
  const prices = await fiveSimPrices(product, true).catch(() => null);
  const offers = countryOffers(prices?.[country], country, cfg.fivesim.minRate);
  if (!offers.length) throw none;
  const priceKobo = fiveSimSellKobo(offers[0], rate, cfg, s.fixedPriceKobo);
  if (priceKobo !== expectedKobo) throw new AppError(409, "PRICE_CHANGED", "The price just changed. Check the new price and try again.", { priceKobo });
  // Other operators of the same country are tried only if they cost us no more than the one that was priced.
  const tries = offers.filter((o) => o.costUsd <= offers[0].costUsd * 1.05).slice(0, 3);
  const label = s.label || serviceLabel(name);
  const [v] = await db.transaction(async (tx) => {
    const wallet = await walletIdForUser(tx, userId);
    const holdId = await placeHold(tx, wallet, priceKobo, "sms_verify", { memo: `Verification code: ${label}` });
    const row = await tx.insert(smsVerifications).values({
      userId, serviceName: name, label, priceKobo, costUsdMilli: usdToMilli(offers[0].costUsd), holdId, provider: "fivesim", country,
    }).returning();
    await linkHold(tx, holdId, row[0].id);
    return row;
  });
  let last: unknown = null;
  for (const o of tries) {
    try {
      const r = await FiveSim.buy(country, o.operator, product);
      if (!r?.id || !r.phone) throw new FiveSimError(200, "unexpected answer");
      // 5sim charged more than the price we showed for: give the number back rather than sell at a loss.
      if (Number(r.price) > o.costUsd * 1.15 + 0.01) {
        console.error(`[5sim] price moved ${o.costUsd} → ${r.price} (${country}/${o.operator}/${product})`);
        await FiveSim.cancel(String(r.id)).catch((e) => console.error("[5sim] cancel after price move", (e as Error).message));
        last = new FiveSimError(200, "price moved");
        continue;
      }
      const [u] = await db.update(smsVerifications).set({
        providerId: `5s_${r.id}`, number: r.phone, operator: r.operator || o.operator, costUsdMilli: usdToMilli(Number(r.price) || o.costUsd),
        endsAt: r.expires && Number.isFinite(Date.parse(r.expires)) ? new Date(r.expires) : new Date(Date.now() + 15 * 60_000), updatedAt: new Date(),
      }).where(eq(smsVerifications.id, v.id)).returning();
      return present(u);
    } catch (e) {
      last = e;
      if (e instanceof FiveSimError && e.noNumbers) continue; // try the next operator
      break;
    }
  }
  await finish(db, v.id, "failed");
  if (last instanceof FiveSimError && last.outOfFunds) {
    await alertSupplierFunds(db, "5sim", { customerFacing: "A customer couldn't get a verification number (they were not charged). Numbers from 5sim stay unavailable until you top up.", adminPath: "/admin/verify" });
    throw new AppError(503, "PROVIDER_ERROR", "Verification numbers are temporarily unavailable. You have not been charged. Please try again in a little while.");
  }
  if (last instanceof AppError && last.code === "PROVIDER_ERROR") {
    throw new AppError(502, "PROVIDER_ERROR", "No number is available in that country right now. You have not been charged. Pick another country or try again shortly.");
  }
  throw last;
}

const fiveSimId = (providerId: string) => providerId.replace(/^5s_/, "");

/** Close a verification: capture on "completed", refund otherwise. Safe to call twice. */
async function finish(db: Db, id: string, status: "completed" | "refunded" | "failed", code?: { code: string; text: string }) {
  return db.transaction(async (tx) => {
    const [v] = await tx.select().from(smsVerifications).where(eq(smsVerifications.id, id)).for("update");
    if (!v || v.status !== "pending") return v;
    if (v.holdId) {
      const capture = status === "completed" ? v.priceKobo : 0;
      const platform = capture ? await platformWalletId(tx) : null;
      await settleHold(tx, v.holdId, capture, platform ? [{ walletId: platform, amount: capture, kind: "revenue:sms_verify" }] : [], {
        refType: "sms_verify", refId: v.id, idempotencyKey: `smsv:${v.id}:settle`,
      });
    }
    const [u] = await tx.update(smsVerifications)
      .set({ status, code: code?.code ?? v.code, smsText: code?.text ?? v.smsText, updatedAt: new Date() })
      .where(eq(smsVerifications.id, id)).returning();
    return u;
  });
}

/** Ask the provider for news on a pending verification. */
export async function refreshVerification(db: Db, id: string) {
  const [v] = await db.select().from(smsVerifications).where(eq(smsVerifications.id, id));
  if (!v || v.status !== "pending" || !v.providerId) return v;
  if (v.provider === "fivesim") {
    const o = await FiveSim.check(fiveSimId(v.providerId));
    const last = [...(o.sms ?? [])].pop();
    const smsText = String(last?.text ?? "");
    const got = last ? String(last.code ?? "").trim() || extractCode(smsText) || smsText.slice(0, 40) : null;
    if (got) {
      const done = await finish(db, id, "completed", { code: got, text: smsText.slice(0, 500) });
      await FiveSim.finish(fiveSimId(v.providerId)).catch(() => null); // tells 5sim the number worked; not needed for the charge
      return done;
    }
    if (fiveSimOutcome(o.status, false) === "refunded") return finish(db, id, "refunded");
    return v;
  }
  const sms = (await TextVerified.sms(v.providerId)).data ?? [];
  const latest = [...sms].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const text = latest?.smsContent ?? "";
  const code = latest ? latest.parsedCode || extractCode(text) || text.slice(0, 40) : null;
  if (code) return finish(db, id, "completed", { code, text: text.slice(0, 500) });
  const p = await TextVerified.get(v.providerId);
  if (outcomeFor(p.state, false) === "refunded") return finish(db, id, "refunded");
  return v;
}

function present(v: typeof smsVerifications.$inferSelect) {
  return {
    id: v.id, service: v.serviceName, label: v.label || serviceLabel(v.serviceName), number: v.number, status: v.status,
    priceKobo: v.priceKobo, code: v.code, smsText: v.smsText, endsAt: v.endsAt, createdAt: v.createdAt,
    country: v.country ? countryLabel(v.country, fsCountries?.names[v.country]) : null,
  };
}

async function own(db: Db, userId: string, id: string) {
  const [v] = await db.select().from(smsVerifications).where(and(eq(smsVerifications.id, id), eq(smsVerifications.userId, userId)));
  if (!v) throw notFound("Verification");
  return v;
}

/** The customer's view of one verification; checks the provider while it's waiting. */
export async function myVerification(db: Db, userId: string, id: string) {
  const v = await own(db, userId, id);
  if (v.status !== "pending") return present(v);
  // Cost control: ask the supplier at most once every 10 seconds per number, however often the page polls.
  if (!(await rateLimit(db, "upstreamPoll", id, { silent: true }))) return present(v);
  const r = await refreshVerification(db, id).catch((e) => { console.error("[verify] refresh", e); return v; });
  return present(r ?? v);
}

export async function cancelVerification(db: Db, userId: string, id: string) {
  const v = await own(db, userId, id);
  if (v.status !== "pending") return present(v);
  if (v.providerId) {
    // A code may have arrived just now: don't refund a delivered code.
    const r = await refreshVerification(db, id);
    if (r && r.status !== "pending") return present(r);
    try {
      if (v.provider === "fivesim") await FiveSim.cancel(fiveSimId(v.providerId));
      else await TextVerified.cancel(v.providerId);
    } catch (e) {
      // 5sim refuses to cancel once an SMS is in ("order has sms") or the order already ended: read it again.
      if (v.provider === "fivesim") {
        const again = await refreshVerification(db, id).catch(() => null);
        if (again && again.status !== "pending") return present(again);
      }
      throw new AppError(400, "CANT_CANCEL", "This number can't be cancelled yet. Please wait a minute and try again, or let it run out: you're refunded automatically if no code arrives.", { cause: String((e as Error).message) });
    }
  }
  return present((await finish(db, id, "refunded"))!);
}

export async function myVerifications(db: Db, userId: string) {
  const rows = await db.select().from(smsVerifications).where(eq(smsVerifications.userId, userId)).orderBy(desc(smsVerifications.createdAt)).limit(20);
  return rows.map(present);
}

/** Cron: settle waiting verifications even if the customer closed the page. */
export async function sweepVerifications(db: Db) {
  if (!textVerifiedConfigured() && !fiveSimConfigured()) return { checked: 0 };
  const pending = await db.select({ id: smsVerifications.id, providerId: smsVerifications.providerId, createdAt: smsVerifications.createdAt })
    .from(smsVerifications).where(eq(smsVerifications.status, "pending")).orderBy(asc(smsVerifications.createdAt)).limit(30);
  let checked = 0;
  for (const p of pending) {
    // A row with no provider id is a rental that never started (crash mid-request): refund after 5 minutes.
    if (!p.providerId) {
      if (Date.now() - p.createdAt.getTime() > 5 * 60_000) await finish(db, p.id, "failed");
      continue;
    }
    await refreshVerification(db, p.id).catch((e) => console.error("[verify] sweep", p.id, e));
    checked++;
  }
  const cfg = await getVerifyConfig(db);
  if (textVerifiedConfigured() && (!cfg.syncedAt || Date.now() - Date.parse(cfg.syncedAt) > SYNC_EVERY_MS)) await syncSmsServices(db).catch(() => null);
  return { checked };
}

/* ---------- Admin ---------- */

export async function verifyAdminOverview(db: Db) {
  const cfg = await getVerifyConfig(db);
  const configured = textVerifiedConfigured();
  const balance = configured ? await TextVerified.account().then((a) => ({ usd: a.currentBalance, error: null }), (e: Error) => ({ usd: null, error: e.message })) : { usd: null, error: null };
  const rate = await getUsdRateKobo(db);
  const [stats] = await db.select({
    completed: sql<number>`count(*) filter (where status = 'completed')::int`,
    refunded: sql<number>`count(*) filter (where status in ('refunded','failed'))::int`,
    pending: sql<number>`count(*) filter (where status = 'pending')::int`,
    revenueKobo: sql<number>`coalesce(sum(price_kobo) filter (where status = 'completed'), 0)::bigint`,
    costMilli: sql<number>`coalesce(sum(cost_usd_milli) filter (where status = 'completed'), 0)::bigint`,
  }).from(smsVerifications);
  const recent = await db.select({
    id: smsVerifications.id, service: smsVerifications.serviceName, status: smsVerifications.status, priceKobo: smsVerifications.priceKobo,
    costMilli: smsVerifications.costUsdMilli, createdAt: smsVerifications.createdAt, email: users.email,
    provider: smsVerifications.provider, country: smsVerifications.country,
  }).from(smsVerifications).innerJoin(users, eq(users.id, smsVerifications.userId)).orderBy(desc(smsVerifications.createdAt)).limit(25);
  const services = await db.select({ name: smsServices.name, providerLabel: smsServices.label, hidden: smsServices.hidden, costMilli: smsServices.costUsdMilli, fixedPriceKobo: smsServices.fixedPriceKobo })
    .from(smsServices).orderBy(asc(smsServices.name));
  const fsOn = fiveSimConfigured();
  const fsBalance = fsOn ? await FiveSim.profile().then((a) => ({ usd: Number(a.balance), error: null }), (e: Error) => ({ usd: null, error: e.message })) : { usd: null, error: null };
  const bySupplier = await db.select({
    provider: smsVerifications.provider,
    completed: sql<number>`count(*) filter (where status = 'completed')::int`,
    refunded: sql<number>`count(*) filter (where status in ('refunded','failed'))::int`,
  }).from(smsVerifications).where(sql`${smsVerifications.createdAt} > now() - interval '30 days'`).groupBy(smsVerifications.provider);
  // What customers would see right now for each app on the second supplier.
  const fsPreview = [];
  if (fsOn) {
    const names = await fiveSimCountryNames();
    for (const [app, product] of Object.entries(cfg.fivesim.routes).slice(0, 10)) {
      const offers = await fiveSimPrices(product).then((p) => bestOffers(p, cfg.fivesim.minRate, 6), () => null);
      const fixed = services.find((x) => x.name.toLowerCase() === app)?.fixedPriceKobo ?? null;
      fsPreview.push({ app, product, error: offers === null, countries: (offers ?? []).map((o) => ({
        label: countryLabel(o.country, names[o.country]), rate: Math.round(o.rate), costUsd: o.costUsd, priceKobo: rate ? fiveSimSellKobo(o, rate, cfg, fixed) : 0,
      })) });
    }
  }
  return {
    fivesim: { configured: fsOn, balance: fsBalance, preview: fsPreview, bySupplier },
    config: cfg, configured, balance, usdRateKobo: rate,
    stats: { ...stats, revenueKobo: Number(stats.revenueKobo), costKobo: Math.round((Number(stats.costMilli) * rate) / 1000) },
    recent,
    services: services.map(({ providerLabel, ...s }) => ({
      ...s,
      label: providerLabel || serviceLabel(s.name),
      costKobo: s.costMilli && rate ? Math.round((s.costMilli * rate) / 1000) : null,
      markupPriceKobo: s.costMilli ? sellPriceKobo(s.costMilli, rate, cfg.markupBps) : null,
      priceKobo: s.fixedPriceKobo ?? (s.costMilli ? sellPriceKobo(s.costMilli, rate, cfg.markupBps) : null),
    })),
  };
}

export async function setSmsServiceHidden(db: Db, names: string[], hidden: boolean) {
  if (!names.length) return { updated: 0 };
  const r = await db.update(smsServices).set({ hidden }).where(inArray(smsServices.name, names)).returning({ name: smsServices.name });
  return { updated: r.length };
}

/** Fixed Naira price for one app (null = back to the markup). Also fetches its cost so the admin sees the margin. */
export async function setSmsFixedPrice(db: Db, name: string, kobo: number | null) {
  const [s] = await db.select({ name: smsServices.name }).from(smsServices).where(eq(smsServices.name, name));
  if (!s) throw notFound("App");
  if (kobo !== null && (!Number.isInteger(kobo) || kobo < 100 || kobo > 100_000_000)) throw badRequest("Enter a price between ₦1 and ₦1,000,000.");
  await db.update(smsServices).set({ fixedPriceKobo: kobo }).where(eq(smsServices.name, name));
  const q = await quoteSmsService(db, name).catch(() => null);
  const rate = await getUsdRateKobo(db);
  const costKobo = q && rate ? Math.round((q.costMilli * rate) / 1000) : null;
  return { name, fixedPriceKobo: kobo, costKobo, belowCost: kobo !== null && costKobo !== null && kobo < costKobo };
}
