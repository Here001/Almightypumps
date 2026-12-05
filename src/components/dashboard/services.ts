/**
 * The services shown on the dashboard home. To add one: add an entry here.
 * "live" services open their screen (view id must be handled in DashboardApp);
 * "soon" ones show as Coming soon.
 */
export type HubService = {
  id: string;
  title: string;
  description: string;
  /** One short line under the tile title. */
  short: string;
  /** SVG path (24x24, stroked) */
  icon: string;
  status: "live" | "soon";
  /** Section on the Services page. */
  group: HubGroup;
};

export type HubGroup = "buy" | "grow" | "sell" | "free";
export const HUB_GROUPS: { id: HubGroup | "shop" | "soon"; title: string }[] = [
  { id: "buy", title: "Buy" }, { id: "grow", title: "Grow" }, { id: "sell", title: "Sell & send" },
  { id: "shop", title: "Shop" }, { id: "free", title: "Free tools" }, { id: "soon", title: "Coming soon" },
];

export const HUB_SERVICES: HubService[] = [
  {
    id: "boost",
    group: "grow",
    short: "Followers, likes and views",
    title: "Boost Account",
    description: "Followers, likes, views and more for Instagram, TikTok, YouTube and 30+ platforms.",
    icon: "M13 2 3 14h7l-1 8 10-12h-7l1-8z",
    status: "live",
  },
  {
    id: "esim",
    group: "buy",
    short: "Travel data or a US line",
    title: "eSIMs",
    description: "Travel data eSIMs for 190+ countries, delivered instantly. Or a US phone line: talk, text and data.",
    icon: "M7 2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM9 12h6v6H9z",
    status: "live",
  },
  {
    id: "giftcards",
    group: "buy",
    short: "Amazon, Apple, Steam and more",
    title: "Gift Cards & Subscriptions",
    description: "Official gift cards and subscription vouchers: Amazon, Apple, PlayStation, Steam and more. Delivered instantly.",
    icon: "M3 8h18v4H3zM5 12h14v9H5zM12 8v13M12 8c-2-4-6-4-6-1s4 1 6 1c2 0 6 2 6-1s-4-3-6 1",
    status: "live",
  },
  {
    id: "airtime",
    group: "buy",
    short: "MTN, Airtel, Glo, 9mobile",
    title: "Airtime & Data",
    description: "Recharge MTN, Airtel, Glo and 9mobile: airtime and data bundles, sent instantly.",
    icon: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2M13 6l-3 5h4l-3 5",
    status: "live",
  },
  {
    id: "cards",
    group: "buy",
    short: "Dollar cards for paying online",
    title: "Virtual Dollar Cards",
    description: "Create a virtual dollar card from your wallet and pay online: subscriptions, apps, ads and shopping.",
    icon: "M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM2 10h20M6 15h4",
    status: "live",
  },
  {
    id: "sell",
    group: "sell",
    short: "Cards or crypto to Naira",
    title: "Sell Gift Cards & Crypto",
    description: "Turn your gift cards, Bitcoin or USDT into Naira, paid into your wallet.",
    icon: "M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
    status: "live",
  },
  {
    id: "ship",
    group: "sell",
    short: "Courier pickup and tracking",
    title: "Send/Receive a Package",
    description: "Send or receive packages with courier pickup and delivery, within Nigeria or from the USA to Nigeria. Compare prices, pay from your wallet, track it live.",
    icon: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
    status: "live",
  },
  {
    id: "docs",
    group: "free",
    short: "Invoices, receipts, CVs · free",
    title: "Business Documents",
    description: "Make invoices, receipts and CVs in minutes and save them as PDF. Free.",
    icon: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
    status: "live",
  },
  {
    id: "invite",
    group: "free",
    short: "A bonus for each friend",
    title: "Invite Friends & Earn",
    description: "Share your link. When a friend you invite starts ordering, you both get a bonus in your wallet.",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6",
    status: "live",
  },
  {
    id: "verify",
    group: "buy",
    short: "SMS codes on a US number",
    title: "Get Verification Code",
    description: "Receive one-time SMS codes on a virtual number.",
    icon: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
    status: "live",
  },
];
