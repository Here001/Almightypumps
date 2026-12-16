/**
 * 5sim (second supplier for verification codes) rules: which number offers to show and what an order
 * status means. No dependencies; tested. 5sim publishes, per country and operator, the price in US$,
 * the stock and the share of numbers that really received a code ("rate"): we only sell what works.
 */
import type { VerifyOutcome } from "./smsVerify";

/** One operator's offer as GET /v1/guest/prices returns it. `rate` is missing when 5sim has too few orders to say. */
export type FiveSimPrice = { cost?: number; count?: number; rate?: number };
export type FiveSimPrices = Record<string, Record<string, FiveSimPrice>>; // country → operator → offer

export type FiveSimOffer = { country: string; operator: string; costUsd: number; count: number; rate: number };

/**
 * All sellable offers of one country, best first: in stock, a known delivery rate of at least `minRate` %,
 * a sane price. Best = highest delivery rate; a tie goes to the cheaper one.
 */
export function countryOffers(ops: Record<string, FiveSimPrice> | undefined, country: string, minRate: number, maxCostUsd = 20): FiveSimOffer[] {
  const out: FiveSimOffer[] = [];
  for (const [operator, p] of Object.entries(ops ?? {})) {
    const cost = Number(p?.cost), count = Number(p?.count), rate = Number(p?.rate);
    if (!(cost > 0) || cost > maxCostUsd || !(count > 0) || !(rate >= minRate)) continue;
    if (!/^[a-z0-9]{1,40}$/.test(operator)) continue;
    out.push({ country, operator, costUsd: cost, count, rate });
  }
  return out.sort((a, b) => b.rate - a.rate || a.costUsd - b.costUsd || a.operator.localeCompare(b.operator));
}

/** The best offer of every country that has one, countries with the best delivery rate first. */
export function bestOffers(prices: FiveSimPrices | undefined, minRate: number, limit = 12): FiveSimOffer[] {
  const out: FiveSimOffer[] = [];
  for (const [country, ops] of Object.entries(prices ?? {})) {
    if (!/^[a-z0-9]{2,40}$/.test(country)) continue;
    const best = countryOffers(ops, country, minRate)[0];
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.rate - a.rate || a.costUsd - b.costUsd || a.country.localeCompare(b.country)).slice(0, limit);
}

/**
 * What a 5sim order status means for the customer. A code we already have always wins.
 * PENDING / RECEIVED = number is live, waiting for the SMS. CANCELED / TIMEOUT / BANNED = no code, money back.
 * FINISHED without a code should not happen; treat it as no code.
 */
export function fiveSimOutcome(status: string, hasCode: boolean): VerifyOutcome {
  if (hasCode) return "completed";
  const s = String(status).toUpperCase();
  return s === "PENDING" || s === "RECEIVED" ? "pending" : "refunded";
}

/** "england" → "England", "northmacedonia" stays as the supplier's own English name when we have it. */
export function countryLabel(name: string, textEn?: string | null): string {
  const t = (textEn ?? "").trim();
  if (t) return t.slice(0, 40);
  return name ? name[0].toUpperCase() + name.slice(1) : name;
}

/** Admin's "our app = 5sim product" lines → map. Bad lines are dropped. */
export function parseRoutes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/[\n,]+/)) {
    const [a, b] = line.split("=").map((x) => x.trim().toLowerCase());
    if (!a) continue;
    const product = b || a;
    if (/^[a-z0-9_]{1,60}$/.test(a) && /^[a-z0-9_]{1,60}$/.test(product)) out[a] = product;
  }
  return out;
}
