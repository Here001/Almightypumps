/**
 * 5sim API client (https://5sim.net/docs), the second supplier for verification codes.
 * Auth: "Authorization: Bearer <API key>". Every call is a GET. Prices and balance are in US dollars.
 * Errors are often PLAIN TEXT, sometimes with status 200 ("no free phones"), so the body is checked before parsing.
 */
import type { FiveSimPrices } from "@/core/fivesim";
import { env } from "./env";
import { AppError } from "./errors";

export function fiveSimConfigured() {
  return Boolean(env().FIVESIM_API_KEY);
}

const base = () => env().FIVESIM_BASE_URL.replace(/\/+$/, "");

export type FiveSimSms = { created_at?: string; date?: string; sender?: string; text?: string; code?: string };
export type FiveSimOrder = {
  id: number; phone: string; operator?: string; product: string; price: number; status: string;
  expires?: string; sms?: FiveSimSms[] | null; created_at?: string; country?: string;
};

/** Thrown for 5sim's own refusals; `reason` is their text (e.g. "no free phones", "not enough user balance"). */
export class FiveSimError extends AppError {
  reason: string;
  constructor(status: number, reason: string) {
    super(502, "PROVIDER_ERROR", status === 401 ? "The second code supplier rejected our key. Check FIVESIM_API_KEY." : `Verification provider error: ${reason || status}`);
    this.reason = reason;
  }
  get noNumbers() { return /no free phones/i.test(this.reason); }
  get outOfFunds() { return /not enough (user )?balance/i.test(this.reason); }
}

async function call<T>(path: string, opts: { auth?: boolean; params?: Record<string, string> } = {}): Promise<T> {
  const auth = opts.auth !== false;
  if (auth && !fiveSimConfigured()) throw new AppError(503, "NOT_CONFIGURED", "The second code supplier isn't set up yet.");
  const url = new URL(`${base()}${path}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Accept: "application/json", ...(auth ? { Authorization: `Bearer ${env().FIVESIM_API_KEY}` } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const text = (await res.text()).trim();
  let json: unknown;
  try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
  // A JSON object/array is an answer; anything else (plain words, a bare string) is 5sim saying no.
  if (!res.ok || json === undefined || json === null || typeof json !== "object") {
    const reason = (typeof json === "string" ? json : text).replace(/\s+/g, " ").slice(0, 160);
    console.error(`[5sim] ${res.status} ${path.replace(/\/\d+$/, "/:id")} ${reason}`);
    throw new FiveSimError(res.status, reason);
  }
  return json as T;
}

const seg = (s: string) => encodeURIComponent(s);

export const FiveSim = {
  profile: () => call<{ id: number; email?: string; balance: number; rating?: number; frozen_balance?: number }>("/v1/user/profile"),
  /** country → operator → { cost (US$), count, rate (% delivered) } for one product. No key needed. */
  async prices(product: string): Promise<FiveSimPrices> {
    const r = await call<Record<string, FiveSimPrices>>("/v1/guest/prices", { auth: false, params: { product } });
    return r[product] ?? {};
  },
  /** country name → English label. No key needed. */
  async countries(): Promise<Record<string, string>> {
    const r = await call<Record<string, { text_en?: string }>>("/v1/guest/countries", { auth: false });
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v?.text_en ?? "")]));
  },
  buy: (country: string, operator: string, product: string) =>
    call<FiveSimOrder>(`/v1/user/buy/activation/${seg(country)}/${seg(operator)}/${seg(product)}`),
  check: (id: string) => call<FiveSimOrder>(`/v1/user/check/${seg(id)}`),
  /** Give the number back (money returns to our 5sim balance). Refused once an SMS has arrived ("order has sms"). */
  cancel: (id: string) => call<FiveSimOrder>(`/v1/user/cancel/${seg(id)}`),
  finish: (id: string) => call<FiveSimOrder>(`/v1/user/finish/${seg(id)}`),
};
