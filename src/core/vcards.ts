/** Virtual dollar cards: pricing and input rules (pure; the provider calls live in src/server/vcards.ts). */

export type CardConfig = {
  /** Added on top of the site's dollar rate when a customer puts money on a card (basis points; 500 = 5%). */
  markupBps: number;
  /** One-off fee for creating a card (kobo). */
  createFeeKobo: number;
  /** Fee on every top-up, on top of the rate (basis points). */
  fundFeeBps: number;
  /** Taken off the site's dollar rate when a closed card's balance is paid back to the wallet (basis points). */
  refundCutBps: number;
  minUsdCents: number;
  maxUsdCents: number;
  /** Open cards one customer may have. */
  maxCards: number;
  /** Which of your Flutterwave balances pays for the dollars. */
  debitCurrency: "USD" | "NGN";
  /** Which card company makes NEW cards (existing cards stay with the company that made them). */
  provider: "flutterwave" | "sudo";
};

export const CARD_DEFAULTS: CardConfig = {
  markupBps: 500, createFeeKobo: 200_000, fundFeeBps: 150, refundCutBps: 300, minUsdCents: 500, maxUsdCents: 50_000, maxCards: 2, debitCurrency: "USD", provider: "flutterwave",
};

const up = (n: number) => Math.ceil(n);

/** "25" / "25.50" dollars → cents, or null. */
export function usdToCents(input: string | number): number | null {
  const s = String(input).replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}

export const centsLabel = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What the customer pays in Naira to put `usdCents` on a card. rateKobo = kobo per $1 (site rate). */
export function cardQuote(usdCents: number, rateKobo: number, cfg: CardConfig, kind: "create" | "fund") {
  if (!Number.isInteger(usdCents) || usdCents < cfg.minUsdCents || usdCents > cfg.maxUsdCents) {
    return { error: `Enter an amount between ${centsLabel(cfg.minUsdCents)} and ${centsLabel(cfg.maxUsdCents)}.` } as const;
  }
  if (!(rateKobo > 0)) return { error: "Dollar cards are unavailable right now. Please try again later." } as const;
  const cardRateKobo = up(rateKobo * (1 + cfg.markupBps / 10_000));
  const fxKobo = up((usdCents * cardRateKobo) / 100);
  const feeKobo = (kind === "create" ? cfg.createFeeKobo : 0) + up((fxKobo * cfg.fundFeeBps) / 10_000);
  // Whole Naira, so the customer never sees kobo.
  const totalKobo = Math.ceil((fxKobo + feeKobo) / 100) * 100;
  return { usdCents, cardRateKobo, fxKobo, feeKobo: totalKobo - fxKobo, totalKobo } as const;
}

/** Naira paid back to the wallet when a card with `usdCents` left on it is closed (rounded down). */
export function cardRefundKobo(usdCents: number, rateKobo: number, cfg: CardConfig): number {
  if (!(usdCents > 0) || !(rateKobo > 0)) return 0;
  return Math.floor((usdCents * rateKobo * (1 - cfg.refundCutBps / 10_000)) / 100 / 100) * 100;
}

export type HolderInput = {
  firstName: string; lastName: string; dob: string; gender: string; title: string; phone: string;
  /** Home address in Nigeria (needed by Sudo). */
  address?: string; city?: string; state?: string; postalCode?: string;
};

/** A BVN is 11 digits. It is sent to the card company once and never stored by us. */
export const validBvn = (bvn: string) => /^\d{11}$/.test(bvn.replace(/\s/g, ""));

/** The cardholder details the card company needs. Adults only. `full` = also a Nigerian home address (Sudo). */
export function checkHolder(h: HolderInput, today = new Date(), full = false): { ok: HolderInput } | { error: string } {
  const firstName = h.firstName.trim().replace(/\s+/g, " "), lastName = h.lastName.trim().replace(/\s+/g, " ");
  const name = /^[A-Za-z][A-Za-z' -]{1,39}$/;
  if (!name.test(firstName) || !name.test(lastName)) return { error: "Enter your first and last name as they appear on your ID (letters only)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.dob)) return { error: "Enter your date of birth." };
  const d = new Date(`${h.dob}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== h.dob) return { error: "That date of birth isn't a real date." };
  const age = (today.getTime() - d.getTime()) / (365.25 * 86_400_000);
  if (age < 18) return { error: "You must be 18 or older to get a card." };
  if (age > 110) return { error: "Check your date of birth." };
  if (h.gender !== "M" && h.gender !== "F") return { error: "Choose your gender as on your ID." };
  if (!["MR", "MRS", "MISS", "MS"].includes(h.title)) return { error: "Choose a title." };
  const phone = h.phone.replace(/[\s-]/g, "");
  if (!/^(\+?234|0)[789]\d{9}$/.test(phone)) return { error: "Enter a Nigerian phone number, like 0803 123 4567." };
  const base = { firstName, lastName, dob: h.dob, gender: h.gender, title: h.title, phone };
  if (!full) return { ok: base };
  if (firstName.length > 20 || lastName.length > 20) return { error: "First and last name can be up to 20 letters each for this card." };
  const address = (h.address ?? "").trim().replace(/\s+/g, " "), city = (h.city ?? "").trim(), state = (h.state ?? "").trim(), postalCode = (h.postalCode ?? "").trim();
  if (address.length < 5 || address.length > 100) return { error: "Enter your home address (house number and street)." };
  if (city.length < 2 || city.length > 40) return { error: "Enter your city or town." };
  if (state.length < 2 || state.length > 40) return { error: "Choose your state." };
  if (!/^\d{6}$/.test(postalCode)) return { error: "Enter your 6-digit postal code (for example 100001 for Lagos)." };
  return { ok: { ...base, address, city, state, postalCode } };
}
