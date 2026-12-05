/** Services the admin can switch off and on (Admin → Services on/off). Ids match the dashboard tiles. */
export const SWITCHES = [
  { id: "boost", label: "Boost Account", hint: "Followers, likes, views (website and reseller API)" },
  { id: "verify", label: "Get Verification Code", hint: "US numbers for SMS codes" },
  { id: "esim_us", label: "eSIMs: US phone line", hint: "The US plans you deliver by hand" },
  { id: "esim_travel", label: "eSIMs: Travel data", hint: "Instant travel data eSIMs" },
  { id: "giftcards", label: "Gift Cards & Subscriptions", hint: "Buying gift cards" },
  { id: "airtime", label: "Airtime & Data", hint: "MTN, Airtel, Glo, 9mobile top-ups" },
  { id: "sell", label: "Sell Gift Cards & Crypto", hint: "Customers selling to you" },
  { id: "ship", label: "Send/Receive a Package", hint: "Courier pickup and delivery" },
  { id: "docs", label: "Business Documents", hint: "Invoices, receipts, CVs" },
  { id: "invite", label: "Invite Friends & Earn", hint: "Hides the tile (bonus amounts are set in Invite friends)" },
  { id: "cards", label: "Virtual Dollar Cards", hint: "Customers create and fund dollar cards. Off until Flutterwave approves card issuing and you switch it on" },
  { id: "p2p", label: "P2P marketplace", hint: "Hides the P2P tab and stops new ads and purchases; open trades carry on" },
  { id: "api", label: "Reseller API", hint: "API keys in customers' Settings and the /api/v2 connection for resellers. Off until you switch it on" },
] as const;
/** Switches that start OFF until the admin turns them on (stored in services_off.on). */
export const DEFAULT_OFF: readonly string[] = ["api", "cards"];
export type SwitchId = (typeof SWITCHES)[number]["id"];
export const isSwitchId = (id: string): id is SwitchId => SWITCHES.some((s) => s.id === id);

/** Which dashboard tile a switch hides (the eSIM tile goes only when both eSIM kinds are off). */
export function hiddenTiles(off: readonly string[]): Set<string> {
  const set = new Set(off.filter((id) => !id.startsWith("esim_")));
  if (off.includes("esim_us") && off.includes("esim_travel")) set.add("esim");
  return set;
}

/**
 * Put Services-page tiles in the admin's chosen order (app_settings `services_order`). Tiles the admin hasn't placed
 * yet (e.g. a new shop category) keep their default order after the placed ones.
 */
export function sortByOrder<T extends { id: string }>(tiles: T[], order: readonly string[]): T[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return tiles
    .map((t, i) => ({ t, k: pos.has(t.id) ? pos.get(t.id)! : order.length + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.t);
}
