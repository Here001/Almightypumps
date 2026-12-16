# Almighty Pumps: project briefing for Claude Code

## Owner rules (always follow)
- **Ask the owner before anything goes live.** Never push to `main`, merge into `main`,
  promote a Vercel deployment to production, or change the Neon `main` branch without
  an explicit "yes" in the conversation.
- Day-to-day work goes on the `dev` branch. Vercel builds every `dev` push as a
  private preview. Send the owner the preview link and ask before promoting.
- Never put secrets (database passwords, Flutterwave keys, provider API keys,
  SESSION_SECRET, CRON_SECRET) in code, commits or this file. They live in Vercel
  environment variables and the local `.env` (git-ignored).
- The owner is building a business, not learning to code: explain results in plain
  words, keep them short, and say what they need to click or approve.

## What the product is
A Nigerian platform (Naira wallet) with:
1. Social-growth reselling: buy followers/likes/views from upstream SMM panels
   (standard panel API v2) and resell with a markup. Pay-on-delivery: money is held,
   then captured, partly captured or refunded based on provider status.
2. P2P marketplace with escrow (layout inspired by Bybit P2P): verified sellers post ads,
   buyer pays into escrow, seller ships, buyer confirms authenticity, funds release
   (7% seller fee; was 3% until 2026-11-04). Auto-release after 48h inspection; auto-refund if not shipped in 72h;
   disputes resolved by admins.
3. Planned: Mockup Studio, business document generator (invoices, receipts, CVs, own
   staff ID cards), website templates.
4. Reseller API (`/api/v2`) so others can resell our services.

Listing rules (`src/core/listingPolicy.ts`): BLOCKED = refused outright, not adjustable:
fake/forged ID and financial documents, counterfeit goods, social media/gaming/email account
sales, stolen cards/logs/hacking tools, weapons and drugs. 2026-11-03 the owner asked to drop
these "hard limits"; Claude declined to (fraud/illegal goods harming third parties) and
softened the rest instead: fewer false positives ("no fakes" is fine), gift cards & crypto
allowed on P2P via the REVIEW queue (listing status `pending` until an admin approves in
/admin/listings), ambiguous "fake" wording also goes to review. The same BLOCKED list
(`blockedReasons`) applies to admin shop products.

## Stack
Next.js 15.5 (App Router) + React 19 + TypeScript, PostgreSQL on Neon via drizzle-orm + pg,
jose sessions, bcryptjs, zod 4, Flutterwave (payments; switched from Paystack 2026-11-03), three.js/gsap/lenis for the 3D homepage.
Hosting on Vercel (functions in `fra1` next to the Frankfurt database).

## Layout
- `src/core/` pure business rules with no dependencies: money (integer kobo), ledger,
  escrow state machine, SMM pricing/parsing, listing policy, crypto helpers.
  Tested by `tests/core.test.ts` (`npm test`, Node's built-in runner, 37 tests).
- `src/server/` database access, wallet (row locks, holds, idempotent ledger),
  market, smm, payments (Flutterwave), auth, env, http helpers.
- Customer dashboard (`app/dashboard` → `src/components/dashboard/`): tabs Services / Orders /
  Wallet / P2P / Settings (URL hash; bottom tab bar on phones). Services = hub of service tiles from
  `src/components/dashboard/services.ts` (Boost Account, Get Verification Code and eSIMs live). Each tile shows its `short` line (2026-11-09, owner's request, replaced "Open"); orange icons kept on purpose.
  IMPECCABLE PASS (2026-11-12, owner chose "all of it" after a mock-up using github.com/pbakaus/impeccable rules; end of app/app.css,
  scoped to `.app-shell`, homepage untouched): Geist everywhere in app screens (`--display` = body font; logo keeps Space Grotesk),
  solid surfaces instead of frosted `.glass`/colour glows (bg #0E1016, rail #0A0B10, raised #161922), sentence-case labels (no
  mono uppercase eyebrows), 10px button radius with no glow, orange focus/selection, AP chevron marks the active sidebar/tab/admin
  item (no coloured border bars), admin Home lists are rows (no nested boxes). Services home = `hub-*`: wallet panel (balance,
  held, Add money / Withdraw → #wallet) + "Recent orders" (`src/server/recent.ts` `recentOrders`: latest 4 across Boost, airtime/
  data, gift cards, travel eSIMs, shop) + services as grouped rows (`group` in services.ts / `HUB_GROUPS`: Buy, Grow, Sell & send,
  Shop (admin categories), Free tools, Coming soon); the header balance pill shows on the other tabs only. Phones: wallet, groups,
  then recent; Help is an outlined button top-right.
  Help button (`.sup-fab`) on phones sits top-right of the page (absolute, scrolls away; `.ap-hello` has right padding for it). Boost Account (#boost) = all SMM/Owlet services: search + platform tiles +
  kind chips + paged service cards (recommended first, then cheapest) + order sheet.
  "Recommended" = provider flag (`provider_recommended`, detected by `isProviderRecommended`;
  sync logs the provider's field names as `[provider] … service fields`) OR admin star
  (`featured`, /admin/services, kept across syncs). Owner asked for a "Buy Account" tile, then to
  rename it: built "Gift Cards & Subscriptions" (official vouchers) instead; selling
  social/gaming accounts stays out (owner's hard limit). Provider extra per-service fields are
  stored in `smm_services.provider_extra` to see how a panel tags "recommended". Catalogue data comes from
  `smm_services.platform/kind/display_name`, set at sync by `src/core/catalog.ts`.
- **Service policy:** `isRestricted` in `src/core/catalog.ts` keeps fake reviews/ratings,
  contest/broadcast/website voting (BBNaija, radio/TV, "IP votes") and fake add-to-carts out
  of the store (hidden at sync). 2026-11-03: owner asked to sell these; agreed to allow
  social-media poll votes only (kind "Poll votes"); Claude declined to enable fake reviews,
  contest votes and add-to-carts (third-party deception, FCCPC/FTC risk, payment-provider risk).
- Settings tab (`Settings.tsx`, `/api/me/settings`): profile (name/phone; email read-only, no email
  sending yet), theme Dark/Light/Match phone (`src/components/Theme.tsx`: localStorage `ap_theme`,
  boot script in <head>, `html[data-theme=light]` tokens in app.css; homepage "/" always dark),
  ₦/$, change password + log out other devices (`users.session_version` in the JWT `v` claim,
  migration 0009), seller application, reseller API keys (create/revoke), admin link, log out.
  Dashboard balance card has an eye button (hide/show balance as *****, remembered in localStorage
  `ap_hide_balance`; also masks the Wallet tab amounts). App colours use `rgb(var(--ov) / a)` overlays + tokens so both themes work; keep it that way.
- Sellers (`src/server/sellers.ts`, migration 0010 `seller_profiles`): Settings → "Become a seller" form
  (shop name, phone, what they sell, bank from `src/core/banks.ts`, 10-digit account, account name,
  ID type+number). Status none → pending → verified/rejected (reason required; re-apply allowed).
  /admin/sellers shows full ID/account (admins only; sellers see masked). Verified sellers get the
  Seller panel in the P2P tab (`SellerPanel.tsx`): post/edit (policy re-check; flagged or previously
  declined → review)/pause/resume/remove ads, orders to deliver (SHIP with proof, or CANCEL = refund),
  sales history, earnings after the 7% fee. APIs: /api/seller/{apply,listings,listings/[id],orders}.
- P2P categories (migration 0011 `listing_categories`, `src/server/listingCategories.ts`, /admin/p2p-categories):
  admin creates categories, each with its own seller questions (`src/core/listingQuestions.ts`: short/long
  answer, number, pick-from-list, yes/no; required flag; hint) and an "needs my approval" switch
  (`requires_review` → ads go to pending). Sellers pick a category first in the ad form and answer its
  questions; answers are stored in `listings.answers`, policy-checked, and shown to buyers.
  `prepareListing` in `market.ts` does all checks for create and update.
- NEGOTIABLE P2P ADS (2026-11-16, owner's request; owner chose "make an offer" with money held + optional guide price; migration 0036):
  listings.price is NULL for negotiable ads; `negotiable`, `guide_price` (shown as "asking around"), `min_offer` (hidden; lower
  offers refused with a generic message). Seller ad form has a Fixed price / Negotiable switch. Buyers tap "Make offer" (price per
  item + qty + note) → `makeOffer` in `src/server/offers.ts` HOLDS unit×qty (hold purpose escrow), one open offer per buyer per ad,
  max 5 open per buyer. Seller (SellerOffers in `Offers.tsx`, top of the Seller panel): Accept (the SAME hold becomes a normal PAID
  escrow trade, stock reduced), Decline (release), Counter (must be higher; 24h for the buyer). Buyer ("My offers" on the P2P tab,
  BuyerOffers): accept counter (old hold released + new hold placed in one transaction, fails if wallet short) → trade; decline
  counter; withdraw. Offers expire after 24h (`expireOffers` in the escrow cron and on read) → money back. Emails via `notifyTrade`
  (exported from market.ts). APIs: POST /api/market/listings/[id]/offer, GET /api/market/offers, POST /api/market/offers/[id]
  {accept|decline|counter|withdraw|accept_counter|decline_counter}. buy() refuses negotiable ads. Neon dev and main have 0036.
- AFTER BUYING (2026-11-16, owner's request): the buy sheet's success screen shows "Track order" (opens the TradeRoom for the new
  trade) and "Chat seller" (TradeRoom with `focus="chat"`: scrolls to the chat and focuses the message box). Same two buttons
  after a buyer accepts a counter-offer (BuyerOffers). buy API returns the trade id.
- CANCEL / REPORT / DISPUTE IN THE TRADE ROOM (2026-11-16, owner's request; migration 0037): buyer sees "Problem with this order?" →
  Cancel order (reason ≥5 chars → `requestCancel` in market.ts sets trades.cancel_status 'pending' + cancel_reason, emails the seller;
  PAID or SHIPPED; once per trade), Raise dispute (now also from PAID), Report seller. Seller sees Accept cancellation (escrow action
  CANCEL_AGREED → CANCELLED + refund) or Refuse (optional note → ESCALATE → DISPUTED, disputes row "Buyer asked to cancel: …", admins
  + buyer emailed). No answer in CANCEL_ANSWER_HOURS (24) → escrow cron ESCALATEs (cancel_status 'expired'). While pending: SHIP is
  refused and AUTO_RELEASE is skipped; a late PAID order is still refunded by AUTO_CANCEL, and the buyer's instant "Cancel & refund"
  after the ship deadline is unchanged. Reports: `seller_reports` (one per buyer per trade, reasons = REPORT_REASONS, NOT in the trade
  timeline so the seller doesn't see it), admins emailed, /admin/reports `AdminReports.tsx` (menu P2P, badge `reports`, Admin Home
  todo; mark handled with a note / reopen; shows how many reports a seller has; links to the customer pages to suspend).
  Action route /api/market/trades/[id]/action takes REQUEST_CANCEL | ACCEPT_CANCEL | REJECT_CANCEL | REPORT {reason, note}.
  Neon dev and main have 0037.
- P2P SWITCH (2026-11-16, owner: "visible My trades button"): top of the P2P tab = `.p2p-switch` Marketplace | My trades (orange count
  of PAID/SHIPPED/DISPUTED) | My ads & sales (verified sellers). p2pView "market" | "trades" | "mine" in DashboardApp. My trades view =
  trades list (empty state + "Browse the marketplace") then "My offers". The list has chips Active (PAID/SHIPPED/DISPUTED) /
  Completed / Cancelled (CANCELLED+REFUNDED) with counts (`TRADE_GROUPS`, `.mt-groups`); `myTrades` returns every open trade first,
  then the latest finished ones (limit 100). `#my-trades` opens it (trade emails link there); after a
  buy/offer the Marketplace calls onViewTrades(focus?).
- P2P tab for everyone = Marketplace (`Marketplace.tsx`, layout inspired by Bybit P2P: seller, badge,
  orders/completion, price, limits, stock, orange Buy (same style as .btn-primary)) → buy sheet (answers, quantity, escrow). Verified
  sellers also get "My ads & sales". "Become a seller" lives only in Settings. Buyers' "My trades" has
  `TradeActions.tsx`: confirm received, dispute, or cancel & refund after the 72h ship deadline.
- Shop picture (migration 0012 `seller_avatars`, bytea in its own table): `ShopPhoto.tsx` in Settings
  (verified/pending) and the Seller panel; the browser crops to a 320px square WebP/JPEG before upload.
  `POST/DELETE /api/seller/avatar` (data URL, ≤300 KB, magic-byte check); served by
  `/api/sellers/[id]/avatar?v=…` only for verified sellers, cached immutable. Marketplace rows and the
  buy sheet show it (initial letter as fallback). Shop pictures stay in the database (one small file per seller).
- Get Verification Code (#verify, migration 0013, `src/server/smsVerify.ts`, `src/server/textverified.ts`,
  `VerifyCode.tsx`, /admin/verify): TextVerified API v2 (auth POST /api/pub/v2/auth with X-API-KEY +
  X-API-USERNAME → bearer; env TEXTVERIFIED_API_KEY / TEXTVERIFIED_API_USERNAME, both set in Vercel
  Preview(dev)+Production; TEXTVERIFIED_BASE_URL overrides for local mocks). US mobile numbers, SMS only. Provider list: ~4.7k rows, `capability` is "Sms" (capital S), `description` = display name (stored in `sms_services.label`, migration 0014); "servicenotlisted" and non-refundable ones are skipped.
  Service list synced daily (`sms_services`, admin can hide); price fetched per service on demand (cached
  15 min) in USD → Naira via the site dollar rate × (1 + markup), rounded up to ₦10 (`src/core/smsVerify.ts`).
  Markup in `app_settings.sms_verify.markupBps` (owner set 300% = 30000 on 2026-11-03; editable in
  /admin/verify, plus pause/resume). Per-app fixed Naira price `sms_services.fixed_price_kobo` (migration 0015,
  "Set price" in /admin/verify; null = markup; admin warned when below cost). Owner confirmed the preview working 2026-11-03. Pay-on-delivery: hold `sms_verify` on rent (create with
  maxPrice = quoted cost), capture to `revenue:sms_verify` when a code arrives, release on
  cancel/timeout/provider failure. One waiting number per customer. Client polls /api/verify/[id] every
  5 s; the sync-orders cron sweeps pending ones. Keep "Allow Non-Refundable Services via API" OFF on
  TextVerified so our refunds match theirs.
- SECOND CODE SUPPLIER: 5SIM (2026-12-16, owner: "Telegram numbers are not working, we need another source"; live data that day:
  Telegram 12 delivered / 45 refunded on TextVerified, none since 5 Dec; migration 0042 `sms_verifications.provider` textverified|fivesim
  + `country`, `operator`; 5sim ids stored as `5s_<id>`). `src/server/fivesim.ts` (docs 5sim.net/docs read from the site: every call is
  a GET with `Authorization: Bearer`, prices/balance in US$, refusals are PLAIN TEXT, "no free phones" comes with status 200),
  `src/core/fivesim.ts` (tested: `bestOffers`/`countryOffers` keep only in-stock offers whose published delivery `rate` ≥ minRate,
  best rate first; `fiveSimOutcome`; `parseRoutes`). Config in app_settings `sms_verify.fivesim` {enabled default OFF, minRate 30,
  markupBps 10000, routes {telegram: "telegram"}}: only the apps in `routes` use 5sim. Quote returns `countries` (best first) → buy
  sheet shows a country list ("Best chance" on the first) → POST /api/verify {service, priceKobo, country} → `startFiveSim`: fresh
  prices, price = max(app's fixed price, cost + 5sim markup), hold, buy (up to 3 operators of that country that cost no more; a number
  that comes back >15% dearer is cancelled) → same pay-on-delivery as before (check → capture + `finish`; CANCELED/TIMEOUT/BANNED →
  release; customer cancel = 5sim cancel, refused once an SMS is in). No offer passes / 5sim down → the app falls back to the US number.
  Admin › Verification codes › "Second supplier" tab: balance, on/off, apps, lowest delivery rate, markup, live preview per app, 30-day
  delivered/refunded per supplier. Env FIVESIM_API_KEY (FIVESIM_BASE_URL for mocks). 5sim.net is allowed in the cloud workspace.
  TESTED ONLY AGAINST A LOCAL STAND-IN (16 steps): real buy/check/cancel field names and whether cancel/time-out refunds our 5sim
  balance need a funded key; check `[5sim]` logs on the first real calls. FACT told to the owner: 5sim's own published Telegram rates
  on 2026-12-16 were low (Lithuania 58%, Portugal 52%, USA 28%, most others under 15%), so this improves Telegram, it does not fix it.
  NOT LIVE YET: needs 0042 on Neon main + push to main + the key (each with the owner's yes). Privacy page should list 5sim once on.
- Money tools (`src/server/adminMoney.ts`, `src/components/AdminMoney.tsx`, GET /api/admin/money?view=…):
  /admin/money = platform wallet (balance, earnings by ledger kind today/7d/30d/all, customer money held,
  withdrawals to pay, open disputes); /admin/withdrawals = MANUAL payouts (owner chose manual 2026-11-03):
  customer requests in Wallet tab (`Withdraw.tsx`, pre-filled from seller payout account or last one, min
  MIN_WITHDRAWAL_KOBO, max 3 waiting) → hold; admin sends the bank transfer, taps "mark paid" (capture) or
  rejects with a reason (release). Queue flags stolen-card patterns (unspent top-ups, topped up <24h,
  account <3 days, account differs from seller profile). /admin/disputes = DISPUTED trades with complaint,
  seller proof, contacts, timeline/messages → Refund buyer / Pay seller (`act` RESOLVE_*). Wallet history
  lines without a memo get friendly names (`kindLabel` in app/dashboard/page.tsx).
- Rate limiting, quotas, throttling, cost control (`src/server/rateLimit.ts`, migrations 0016 + 0034 `rate_limits.rule`, maths in
  `src/core/rateLimit.ts`; security audit + rework 2026-11-09, owner's request): Postgres fixed-window counters (shared across Vercel
  instances), keys HMAC-hashed (no raw IPs/emails), rule name stored for stats. `LIMITS` = every rule; a rule `x` with `xDay` also checks
  the DAILY QUOTA automatically (orders, buys, verifications, quotes, shipping, P2P, support, uploads, money, sign-in, reseller API per key
  50k/day). Owner edits any limit in Admin › Website › "Limits & usage" (/admin/limits, `AdminLimits.tsx`, /api/admin/limits; overrides
  in app_settings `rate_limit_overrides`, cached 60 s, logged in admin_actions; page shows 24 h used/blocked per rule). SITE-WIDE THROTTLE
  in `route()` (src/server/http.ts) for every API request except /api/webhooks/ and /api/cron/: in-memory burst per caller (240 reads /
  60 writes per minute) + per network ceiling (3000/600), plus Postgres `writeIp` (per caller) and `writeNet` (per network) on changes.
  CALLER = hashed session cookie when signed in, else IP (`callerKey`): Nigerian mobile networks share IPs (CGNAT), so per-IP-only limits
  would block real customers; per-IP limits were raised (loginIp 100/15min, registerIp 30/h) and per-account limits do the protecting.
  `catalogIp` on public catalogue (smm/services, shop/[slug]); `fundCheck` on /api/wallet/verify; reseller /api/v2 blocks a network after
  20 wrong keys/hour (`apiKeyFail` + `isOverLimit`). COST CONTROL: `upstreamPoll` (supplier status checks at most every 10 s per order in
  myVerification/myTopup/myGiftOrder/myTravelOrder); email budget in `sendNotice` (`emailNotice` 2000/day site-wide, `emailTo` 40/day
  per customer address, admins exempt; login codes not affected). requireCron uses timingSafeEqual. Over a limit = 429 + Retry-After
  ("Please wait N minutes" / "today's limit… resets in N hours"); a failing counter allows the request. Counters >1 day old pruned by cron.
  SQL INJECTION TEST (2026-11-09, owner's request, LOCAL copy only): all queries go through drizzle (parameterized); the only
  sql.raw is smm.ts `excluded.<constant column>`. 24 payloads (OR 1=1, UNION, stacked DROP/UPDATE, error-based, pg_sleep time-based)
  × 34 inputs (auth, searches, ids, forms, reseller API, admin searches), 806 requests: no bypass, no leak, no delay, no 500, data intact.
  Searches escape LIKE wildcards (support inbox fixed the same day). Script: scratchpad sqli.js pattern (rotate x-forwarded-for, many sessions).
- PENTEST (2026-11-17, owner's request, LOCAL copy only; scripts scratchpad pen1/pen2/pen3.js): all 81 static API routes anonymous
  → 401/403; user on admin routes → 403; forged sessions (alg none, swapped sub, weak keys) → 401; cross-site POSTs → 403; unsigned
  cron/webhooks → 401; IDOR on trades/offers/ads/files refused; mass assignment (role, seller status) ignored; bad amounts refused;
  races (12 buys with money for 1, 8 withdrawals, refund-vs-payout) → exactly one wins, ledger consistent; uploads allow-listed +
  magic bytes; no secrets in git history or client bundle; `npm audit` clean. FIXED: suspended / no-longer-verified sellers' ads
  were still on sale (browse filter + `assertSellerCanSell` in buy, makeOffer, openTrade); malformed ids gave 500 (pg 22P02/22003 →
  404 in `toAppError`); API JSON now `Cache-Control: no-store`; `clientIp` prefers x-vercel-forwarded-for / x-real-ip; jwtVerify pinned
  to HS256; length caps on chat, ad and withdrawal fields; extra Permissions-Policy entries. ADVICE given to the owner: authenticator
  2FA on Vercel/Neon/GitHub/Flutterwave/Zoho/cron-job.org, CSP still allows inline scripts (nonce = later job), licensed escrow
  partner, delete unused TURNSTILE_* env vars, preview uses live TextVerified/eSIM keys.
- Providers from the admin (migration 0017, /admin/providers `AddProvider` + card "Edit"): paste any standard
  SMM panel (API v2) URL + key → "Test connection" (balance + service count) → save. Keys are stored
  AES-256-GCM encrypted in `smm_providers.api_key_enc` (`src/server/secretBox.ts`, key derived from
  SESSION_SECRET: changing SESSION_SECRET means re-pasting provider keys), shown only as ••••last4;
  `api_key_env` still works for env-held keys (Owlet). Non-NGN panels: ₦ per unit, or blank = follow the site
  dollar rate (`fx_auto`, refreshed on each sync). New key/URL is tested before saving; http allowed only for
  localhost (tests). "Connections" list at the top of /admin/providers: On/Off switch per API (= `active`;
  Disconnect/Connect also on each card) and Remove (DELETE /api/admin/providers/[id]; refused if any of its
  services has orders, then disconnect instead).
- Same service from several providers (migration 0018): generated `smm_services.match_key` =
  platform|kind|lowercased alphanumeric name. Only copies from DIFFERENT providers are combined (Owlet itself has
  ~2k same-named services; those all stay listed): `notBeatenByOtherProvider()` hides a service when another connected
  provider sells the same key cheaper (tie: lower public_id). Used by `browseServices` and `serviceCatalog`; recommended
  if any provider's copy is. `placeOrder` uses the customer's pick if on sale, else the cheapest other-provider copy
  priced ≤ what they were shown (else "price just changed"). Reseller /api/v2 `services` still lists every copy.
  Migrations 0017–0018 applied to dev and production (2026-11-04, owner's yes).
- eSIMs sold by hand (#esim, migration 0019, `src/server/esim.ts`, `src/core/esim.ts`, `Esim.tsx`, /admin/esim
  `AdminEsim.tsx`): owner's supplier (Airvoice-style US prepaid, AT&T) has no API and blocked his country, so the
  admin defines plans (name, network, description, keep-number on/off + fee) with a price grid (data label ×
  months → ₦; quick-fill rows). Customer: data chips → length cards (per-month + % saving vs 1 month) → IMEI
  (14–16 digits, Luhn for 15) → new number or keep number (port-in: number, carrier, account no., PIN, ZIP,
  holder; stored encrypted with secretBox and wiped on deliver/refund) → hold `esim_order` (max 3 pending).
  Admin queue: copy IMEI/port details, deliver with US number + activation code (LPA:1$…, or SM-DP+ + code,
  or uploaded QR picture) + note → capture to `revenue:esim`; or refund with a reason. Customer sees number,
  QR (generated server-side with `qrcode` 1.5.4), iPhone one-tap install link, SM-DP+/code with copy buttons.
- FREE PHONE CHECK FOR US eSIMs (2026-11-24, owner: "check their IMEI without loading funds"; migration 0038 `imei_checks`,
  `src/server/imeiChecks.ts`): top of the US phone line screen = "Check my phone first (free)" (`PhoneCheck` in Esim.tsx; IMEI
  validated like orders; no wallet balance needed; max 3 pending; limit `imeiCheck` 6/h, 12/day) → POST /api/esim/imei-check →
  admins emailed → Admin › eSIMs › "Phones to check" chip (`PhoneChecks` in AdminEsim.tsx, /api/admin/imei-checks): Works /
  Doesn't work (reason required) → customer emailed + sees it; "Order for this phone" fills the order form's IMEI. The same IMEI
  answered in the last 90 days is answered instantly for anyone; one answer clears every pending check of that IMEI. The `esim`
  admin badge = pending orders + pending phone checks. MANUAL because the supplier has no API (an automatic paid IMEI service was
  mentioned to the owner as a later option). Neon dev and main have 0038 (main 2026-11-24, owner's yes).
- eSIM DELIVERY BY QR UPLOAD + OUR LOGO + INSTALL GUIDE (2026-11-24, owner's request after the first real Airvoice order): the
  deliver form's first/default choice is now "Upload QR code" (it existed as "QR picture" but was missed). The admin's browser reads
  the code inside the picture (`readQr` in AdminEsim.tsx, `jsqr` 1.4.0 pinned) and sends it as the LPA, so the customer gets OUR
  QR (level H, AP mark in the middle: `brandQrSvg` in src/core/esim.ts, tested; verified to scan to the supplier's exact code),
  one-tap iPhone install and copy buttons; if the picture can't be read it is shown as it is (admin is told). `InstallGuide` in
  Esim.tsx shows with every delivered order: IMEI-locked / install once / message Help, iPhone + Android steps incl. APN (older
  iPhones and Android: "message us in Help for the APN"; the supplier's name isn't shown). Phone-check wording: pending = "With our
  team" + "you'll get the answer by email". Next bumped to 15.5.29 (security advisories). AUTOMATIC IMEI CHECKS researched for the
  owner (imeicheck.com ~$0.06 iPhone lock check, imei.info from ~$0.02 model lookup; no AT&T API): waiting for the owner's decision.
- eSIM STATE (2026-11-24, owner's request; migration 0039 `esim_orders.us_state`): customers getting a NEW number must pick
  the US state they want it from (`US_STATES` in src/core/esim.ts, select `#es-state` in Esim.tsx; not asked when keeping a
  number). Shown to the admin on the order ("New number from Texas") and in the new-order email. Neon dev and main have 0039 (main 2026-12-03, owner's yes).
- EMAILS LANDING IN SPAM (2026-12-03, owner's report): DNS checked in Vercel: Resend DKIM (`resend._domainkey`), `send` / `rsend`
  CNAMEs, DMARC `p=none`, Zoho SPF/DKIM/MX all present, so the cause is mostly a one-month-old domain with no sending reputation.
  Code: default EMAIL_FROM is now "Almighty Pumps <support@almightypumps.com>" (was no-reply@), emails are full HTML documents with a
  hidden preheader and a footer (`wrap` in email.ts), code subject = "Your Almighty Pumps code: 123456". Owner told to: check Resend →
  Domains is all "Verified", make sure the support@ mailbox exists, mark as "Not spam", and add Google Postmaster Tools. DMARC could
  move to p=quarantine later (needs the owner's yes: live DNS).
- VIRTUAL DOLLAR CARDS (2026-12-05, owner's request; built for the PREVIEW before Flutterwave has approved card issuing; migration
  0040 `card_holders`, `virtual_cards`, `virtual_card_ops` + holds purpose `vcard`). Provider = Flutterwave v3 virtual cards via the
  existing `flutterwave()` helper (`src/server/vcards.ts`; POST /virtual-cards, GET /virtual-cards/:id, /fund, /withdraw,
  /status/block|unblock, /terminate, /transactions; field names from memory: check `[vcards]` logs on the first real calls). Rules in
  `src/core/vcards.ts` (tested): price = site dollar rate × (1 + markup) + create fee + top-up fee, rounded up to whole Naira; close
  refund = site rate − cut. app_settings `virtual_cards` (`CardConfig`: markupBps 500, createFeeKobo ₦2,000, fundFeeBps 150,
  refundCutBps 300, $5–$500, 2 cards, debitCurrency USD|NGN). Switch `cards` in SWITCHES, DEFAULT_OFF (on in Neon dev only).
  Customer tile #cards (`VirtualCards.tsx`, group Buy): cardholder details once (name, DOB 18+, gender, title, phone; stored
  encrypted with secretBox) → create (hold → provider → capture `revenue:vcard` / release) → card sheet: Show card number (fetched
  live, rate limit `cardDetails`, hidden after 1 min), Add money, Freeze/Unfreeze, Payments (90 days), Close card (withdraw what's
  left → `refund:vcard` to the wallet → terminate). CARD NUMBERS / CVV ARE NEVER STORED OR LOGGED and never shown to admins: only the
  provider card id + last 4. Unclear provider answer (time-out / 5xx) = op stays `pending` with the money on hold, admins emailed,
  settled by hand on /admin/cards (`AdminCards.tsx`: To check, Rate and fees, Cards; badge `cards`). Freeze and close work even when
  the switch is off, and the #cards screen still opens by link. APIs /api/cards, /api/cards/[id]?view=balance|details|transactions,
  /api/admin/cards; limits `cardOp` 10/h 30/day. NOT DONE YET: Flutterwave's approval + their card fees, declined-payment fees and
  card webhooks, Terms/Privacy text for cards, per-customer BVN if Flutterwave requires it. Neon dev and main have 0040 (main 2026-12-05, owner's yes; the switch is OFF on live).
- SECOND CARD COMPANY: SUDO AFRICA (2026-12-05, owner: "still no response from Flutterwave, build the backup"; migration 0041
  `virtual_cards.provider` flutterwave|sudo + `provider_account_id`; code live 2026-12-05 with owner's yes; cards switch still OFF on live, Flutterwave still the default). `src/server/cardProviders.ts`
  = `CardProvider` interface (create/get/fund/freeze/close/transactions/secrets) with `flw` and `sudoProvider`; vcards.ts calls
  `providerOf(card.provider)`, so old cards stay with the company that made them. Admin › Virtual cards › "Card company" picks who
  makes NEW cards (`CardConfig.provider`, default flutterwave) and shows Sudo's dollar balance. Sudo (docs.sudo.africa; live
  https://api.sudo.africa, sandbox https://api.sandbox.sudo.cards): customer needs BVN + home address (`checkHolder(..., full)`;
  BVN is sent once to POST /customers and NEVER stored, only `sudoCustomerId` in card_holders), POST /cards (whole dollars only, USD
  MasterCard, debit = our USD settlement account), fund = POST /accounts/transfer into the card's account, freeze/close = PUT
  /cards/{id}. A new card can be `pending` while Sudo verifies the customer: hold kept, op pending, card "Being set up",
  `refreshPendingCards` (on view + sync-orders cron) captures or refunds with the reason and emails the customer; these don't count in
  the admin badge. Card number/CVV for Sudo never touch our server: GET /cards/{id}/token → Sudo's Secure Proxy script
  (js.securepro.xyz, vault id sandbox we0dsa28s / live vdl2xefo5) draws them in an iframe (`SecureField` in VirtualCards.tsx; CSP
  script-src/frame-src allow securepro.xyz + verygoodvault.com: frame hosts are a best guess). Settlement account / funding source
  are discovered and cached in app_settings `sudo_ids` (or env SUDO_USD_ACCOUNT_ID / SUDO_FUNDING_SOURCE_ID). Env: SUDO_API_KEY,
  SUDO_BASE_URL (sandbox), SUDO_VAULT_ID. TESTED ONLY AGAINST A LOCAL STAND-IN (13 steps incl. pending/refused verification, 5xx,
  close refund, old Flutterwave card after the switch); the secure card-number viewer and real field names need Sudo sandbox keys:
  check `[sudo]` / `[vcards]` logs on the first real calls. Owner must: sign up at Sudo, finish business checks, fund a USD account,
  put SUDO_API_KEY in Vercel, pick Sudo in the admin. Reported Sudo pricing (unconfirmed): ~$500/month for USD programmes + per-card fees.
- CATALOGUE SYNCS WRITE ONLY WHAT CHANGED (2026-12-07, owner's request): the upserts in `syncServices` (smm.ts), `syncTravelPackages`,
  `syncSmsServices`, `syncGiftProducts` have a `setWhere … IS DISTINCT FROM excluded…`, and `reprice()` only touches rows whose price
  changes; the SMM upsert no longer sets rate_kobo on conflict (reprice does). Local test: unchanged catalogue = 0 rows written,
  5 changed = 5 written. FACTS checked on Neon main that day: travel/SMS/gift catalogues already sync once a DAY (SYNC_EVERY_MS 24h,
  from the sweeps in the sync-orders cron), ~6k rows a day, not 250k an hour; the Boost (smm_services) catalogue has NO automatic
  sync (admin button only; last live sync 2026-11-08). Neon stays awake because cron-job.org calls sync-orders every 5 min and
  escrow every 15 min, not because of catalogue writes.
  DAILY BOOST SYNC (2026-12-08, owner's yes): `syncServicesDaily` in smm.ts, last step of the sync-orders cron (only if the run is
  under 20 s): one connected provider per run when its last sync is >24h old; a failed try waits 1h; state in app_settings
  `boost_sync` {at, tried} per provider id. Admin "hidden" choices and stars survive; services in the owner's old turn-off-by-price
  ranges that are NEW at the provider do appear on sale (that tool was a one-off). Cron reply has `boostCatalogue`. Live 2026-12-08.
  NEON DEV BRANCH WAS DELETED by the owner on 2026-12-06 (confirmed: branch not found), so preview deployments have no database;
  owner said push this change straight to live. Each later change still needs its own yes; ask whether to recreate a dev branch.
- Login security (2026-11-04): `PasswordInput.tsx` eye toggle on all password fields; "Remember me" on /login =
  30-day cookie + JWT claim r=1, otherwise a browser-session cookie with a 12h token (`startSession(userId, remember)`;
  password change / log-out-others keep the current choice); remembered email in localStorage `ap_login_email`
  (never the password). EMAIL CODES replaced Cloudflare Turnstile (owner's choice 2026-11-04; `src/server/captcha.ts` and
  the CSP entries for challenges.cloudflare.com removed; TURNSTILE_* env vars are unused): migration 0021
  (`users.email_verified_at`, existing users marked verified; `email_codes`, `trusted_devices`), `src/server/emailCodes.ts`,
  `src/server/email.ts` (Resend API; env RESEND_API_KEY, EMAIL_FROM default "Almighty Pumps <no-reply@almightypumps.com>",
  RESEND_BASE_URL for mocks). A 6-digit code (10 min, 5 tries, HMAC-stored) at sign-up and when logging in on a device
  without a valid `ap_device` cookie (trusted 30 days; other devices forgotten on password change / log-out-others).
  Login/register reply { needsCode, challenge, email, purpose } → POST /api/auth/verify { challenge, code } (or
  /api/auth/verify/resend). An unfinished sign-up can be redone with the same email. Codes are OFF (straight log in)
  while RESEND_API_KEY is unset, so set it in Production before/with going live. Weak/common passwords refused (`weakPassword`). `middleware.ts` blocks cross-site POST/PUT/PATCH/
  DELETE to /api/* (Origin/Sec-Fetch-Site), except /api/v2, /api/webhooks/, /api/cron/. next.config.mjs adds HSTS,
  CSP (scripts self+inline+challenges.cloudflare.com, fonts.googleapis/gstatic, img data:/blob:, frame-ancestors none,
  form-action self; upgrade-insecure-requests only on Vercel) and COOP. Generic "email and password don't match"
  with a dummy bcrypt compare already existed, as do the login/signup rate limits.
- Forgot password (2026-11-04, migration 0022 adds purpose 'reset' to email_codes): "Forgot password?" link on /login →
  /forgot-password (`ForgotPassword.tsx`) → POST /api/auth/forgot (same reply for unknown emails: fake challenge) → code +
  new password → POST /api/auth/reset (`resetPassword` in auth.ts: weak-password check first, then `checkCode(..., ["reset"])`,
  bumps session_version, forgets other trusted devices, signs in here). /api/auth/verify only accepts signup/login codes.
- Manual top-ups: bank transfer + crypto (2026-11-04, owner's choice "manual for now", migration 0022 `manual_deposits`,
  `src/server/manualPayments.ts`, `ManualPay.tsx` in the Wallet tab, /admin/payments `AdminPayments.tsx`, /api/wallet/manual,
  /api/admin/payments). Admin lists methods in app_settings `manual_payments` (bank: bank/10-digit account/name; crypto:
  coin/network/address, QR generated server-side), crypto rate ₦ per $1 (0 = site dollar rate; USDT/USDC etc. get an
  exact coin amount, others "$X worth of"), extra notify emails. Customer: method → ₦ amount (min MIN_FUNDING_KOBO) →
  exact instructions (bank narration code `AP-xxxxxx` from user id) → tx hash / sender name → "I have made payment"
  (max 3 pending; crypto tx IDs can't be reused) → every admin's email (+ extra emails) gets a notice via `sendNotice`
  (`src/server/email.ts`). Admin "Confirm & fund" (amount editable) = creditWallet kind `deposit`, idempotency
  `manual:<id>`; or reject with a reason. Customer is emailed either way. Terms/Privacy defaults mention it. eSIM tab
  shows "US phone line" first (default), then "Travel data · instant" (owner's request).
- SUPPLIER OUT OF MONEY (2026-11-04, owner's request, migration 0023): `src/server/supplierFunds.ts` (`isOutOfFunds` regex on
  supplier errors, `alertSupplierFunds` emails all admins at most once an hour per supplier via app_settings
  `supplier_alerts`). NO AUTOMATIC REFUND while waiting (owner's rule 2026-11-05: hold the money, show pending, email the
  admins, admin tops up then taps "I've topped up: retry all now" on Admin Home → POST /api/admin/retry-waiting, which runs
  retryQueuedOrders + gift/topup/travel sweeps + `retryWaitingShipments`; the crons also retry every few minutes). Only a real
  (non-balance) refusal refunds. Boost: `placeOrder` keeps the hold and sets smm_orders.status `QUEUED`
  ("In queue" for customers; /api/v2 shows Pending); `retryQueuedOrders` in the sync-orders cron re-sends oldest first,
  stops per provider while still broke. Packages: migration 0031 adds shipments status `waiting_funds` (booking kept on hold;
  `arrangePickup` shared by book + retry; admin can cancel & release from /admin/shipping; customers can't cancel it). Gift cards / airtime / travel eSIMs:
  `waiting_funds` column; `sendGiftOrder` / `sendTopup` / `sendTravelOrder` re-send from the existing sweeps; customers see
  "In the queue… only charged once delivered". TextVerified (can't wait): customer gets "temporarily unavailable" and admins
  are emailed. Admin Home shows "Top up <supplier>: N orders waiting" (`waitingBySupplier`), badge key `waitingFunds`.
- SELL GIFT CARDS & CRYPTO (2026-11-04, owner's request; manual review desk, migration 0024 `trade_ins` + `trade_in_images`
  (bytea photos), `src/server/sellDesk.ts`, customer tile "Sell Gift Cards & Crypto" (#sell, `SellDesk.tsx`, chips "Sell gift
  cards" / "Sell crypto"), admin /admin/sell (`AdminSell.tsx`, menu "Gift cards & crypto bought", badge `sell`), /api/sell,
  /api/admin/sell, /api/admin/sell/images/[id] (admin-only)). Config app_settings `sell_desk` {enabled (default OFF),
  dailyLimitKobo per customer per 24h, cards[{name, currency, physicalRateKobo, ecodeRateKobo (₦ per 1 unit; 0 = not
  bought), min, max, note}], coins[{coin, network, address, rateKobo per $1, min $}]}. Customer submits value + e-code /
  photos (shrunk in-browser, ≤4, magic-byte checked) or crypto tx hash; duplicate code/hash refused; max 5 pending.
  Admins emailed; "Approve & pay" (amount editable) = creditWallet kind `tradein:giftcard|crypto`, idempotency
  `tradein:<id>`; reject with reason; customer emailed. Terms default has a "Selling us gift cards or crypto" section.
  Owner was told: crypto buying needs SEC registration in Nigeria (ARIP, draft rules Aug 2026) → automate later via a
  licensed partner (Breet or Busha API) and get legal advice; gift cards carry fraud risk (KYC, limits).
- Legal pages (2026-11-04): /privacy and /terms (`app/privacy`, `app/terms`, shared `src/components/LegalPage.tsx`,
  CSS `.legal-doc` (NOT `.legal`: that class is the homepage footer's mono copyright line)). Plain-English drafts,
  NDPA 2023, list every processor (Flutterwave, SMM providers, TextVerified, eSIM supplier, Cloudflare Turnstile with
  the Turnstile Privacy Addendum link required for Invisible mode, Vercel, Neon EU, Zoho), cookies ap_session/ap_vid,
  escrow 72h/48h/7%, ₦1,000 top-up / ₦2,000 withdrawal minimums, prohibited items. Linked from the homepage footer and
  the sign-up form. Owner told to have a lawyer review. Keep them in sync when features/processors change.
  EDITABLE in Admin → Legal pages (/admin/legal, `AdminLegal.tsx`, /api/admin/legal): text stored in app_settings
  `legal_privacy` / `legal_terms` as {body, updated YYYY-MM-DD (Lagos)}; originals in `src/content/legal.ts` (used until
  edited and for "Reset to original"). Safe mini-format (`src/core/miniMarkdown.ts` + `RichText.tsx`): ## / ### headings,
  "- " bullets, **bold**, [text](https|mailto|/path) links; never renders HTML; js: links stay plain text. Pages are
  force-dynamic so saves show immediately.
  PUBLIC CONTACT EMAIL = support@almightypumps.com (owner's rule, 2026-11-04): use it everywhere customers see
  (legal pages, footer Support link); hello@ is only for supplier sign-ups.
- ADMIN FRAME (redesign 2026-11-04, owner asked for "simple and easy"): `app/admin/layout.tsx` → `AdminShell` in
  `src/components/AdminNav.tsx` (sidebar on computers; on phones a sticky top bar with page title + "Menu" button that opens a
  drawer). Menu groups live in `src/components/adminMenu.ts` (Home; Customers; Money; What you sell; P2P marketplace; Website) with red
  count badges from `adminCounts` (`src/server/adminHome.ts`, refreshed via GET /api/admin/counts on every page change).
  /admin = Home: "Needs your attention" (payments to confirm, withdrawals, disputes, US eSIMs, shop orders, stuck instant
  orders >15 min, seller applications, ads to review), today's numbers (Lagos day: sales, top-ups, new customers, platform
  wallet + money customers hold) and a card per menu group with one-line descriptions. Insights moved to /admin/insights
  ("Visitors & sales"). New admin pages: add them to `adminMenu.ts` (+ a description in ABOUT in app/admin/page.tsx).
- ADMIN PAGE TABS (2026-11-16, owner: "what I click is what should open, no click-and-scroll"): `src/components/AdminPageTabs.tsx`,
  used by AdminShell. Every top-level `<section>` of an admin page becomes a tab (label = its h2/h3, else aria-label, else
  "Overview"); only the open one shows; PREFER map puts the main job first (payments → To confirm, sell → To check, shipping →
  Packages, switches → Switch services, providers → Connections, whatsapp → Overview, services → Overview); open tab kept in `#t=`;
  a section that appears after a click (editor/form) opens automatically. SKIP: /admin, /admin/instant (own tabs), /admin/insights,
  /admin/p2p-categories. `useRevealOnClick` scrolls a form/editor/panel that opens below the fold into view. Phones: the big h1 is
  hidden (the top bar names the page) and the intro clamps to 2 lines; the tab bar is sticky under the top bar. New admin pages
  get tabs automatically when they have 2+ cards (give each card an h2).
- `app/api/**` route handlers; `app/page.tsx` 3D homepage; `app/signup`, `app/login`,
  `app/dashboard`; `app/admin` (Insights, Growth providers, Services, Pricing, Shop, Listings review; admins only).
- Shop (`src/server/shop.ts`, /admin/shop, migration 0008): admin categories → products. Delivery
  `code` (admin pastes codes; buyer instantly gets the next unused one, paid at once) or `manual`
  (hold placed; admin marks delivered = capture to platform wallet `revenue:shop`, or refunds).
  Optional `ask_customer` question and `stock_limit` for manual. Categories with a live product
  show as tiles on the customer Services home (`#shop-<slug>`), replacing a same-named
  "coming soon" tile. Customer shop orders + codes show under Orders. NOTE: correlated SQL
  subqueries must name the outer table explicitly ("shop_products"."id"); drizzle renders
  single-table columns unqualified, which silently binds to the inner table.
- Pricing (`src/server/pricing.ts`, /admin/pricing): markup = most specific of
  `smm_pricing_rules` platform+kind → platform (kind NULL) → provider `markup_bps`.
  `reprice()` recomputes `rate_kobo` in SQL (same maths as `sellRatePer1000`); called after
  rule changes, provider markup changes and every sync. Minimum order amount lives in
  `app_settings.min_order_kobo` (0 = none), enforced in `placeOrder` (web + /api/v2) and
  shown in the order sheet.
- Dollar display: `app_settings.usd` JSON (`UsdConfig` in `src/core/currency.ts`): mode `auto`
  (market rate from open.er-api.com, refreshed every 6h by the sync-orders cron and the admin
  pricing page; optional % adjustment; a failed fetch keeps the last good rate) or `manual`.
  Override the feed URL with env `FX_RATE_URL` (tests). Display only: wallet, top-ups and charges stay in Naira. Customer ₦/$ switch
  (`src/components/dashboard/Currency.tsx`, remembered in localStorage); formatting in
  `src/core/currency.ts`. Charged amounts always show Naira (`charge()`), with ≈$ alongside.
- 2026-11-04 owner's request: on LIVE (Neon main) hid every on-sale Boost service priced ₦0–₦480 or ₦2,000–₦2,970 per 1k
  (1,842 services, hidden_reason 'admin', 12,808 left on sale). IDs saved in app_settings `boost_hidden_by_price_2026_11_04`
  for a one-step undo. One-off: new services or later price changes in those ranges are NOT auto-hidden.
  Owner then asked for a tool, NOT a rule: "Turn off by price" panel at the top of /admin/services (`AdminPriceHide.tsx`,
  POST /api/admin/services/price-hide {preview|apply|undo}, `previewPriceHide`/`applyPriceHide`/`undoPriceHide` in smm.ts):
  up to 10 ₦-per-1k ranges, count per range, apply once (hidden_reason 'admin'), "Undo last" from app_settings
  `boost_price_hide_last` {ids, ranges, at}.
- Service visibility: `smm_services.hidden_reason` null = on sale, `admin` (hidden in
  /admin/services, survives syncs), `policy` (isRestricted; can't be unhidden), `provider`
  (dropped upstream or 0-priced; returns on next sync if listed). `active` mirrors it.
- Phone comfort (2026-11-04, owner's request; end of app/app.css): `touch-action: manipulation` (no double-tap zoom,
  pinch still works on purpose: no maximum-scale/user-scalable=no), `overflow-x: clip` on html/body, body
  `user-select: none` + no tap highlight/callout with text re-enabled for inputs, codes (.ap-code = select all),
  addresses/facts, legal text, admin lists and `.selectable` (add that class to anything customers must copy);
  all inputs 16px on ≤900px screens (iOS focus-zoom). Viewport: width=device-width, initialScale 1, minimumScale 1.
- SEO / AI search (2026-11-04): `src/core/site.ts` (SITE_URL https://almightypumps.com always; `isIndexable()` = VERCEL_ENV
  production, so previews are noindex + robots Disallow /). Root metadata (metadataBase, title template "%s · Almighty Pumps",
  keywords, OG/Twitter, en_NG, GOOGLE_SITE_VERIFICATION / BING_SITE_VERIFICATION env → verification meta). Page titles that
  already end in "· Almighty Pumps" use `title.absolute`; canonical set per page (homepage in app/page.tsx). noindex:
  /dashboard, /admin, /login (follow), /forgot-password. Public service pages: `src/content/seoPages.ts` (13 pages, honest copy,
  NO invented reviews/ratings/prices) → /services and /services/[slug] (static, `PublicShell.tsx`, JSON-LD Service + FAQPage +
  BreadcrumbList; index = ItemList). Homepage JSON-LD Organization + WebSite + OfferCatalog; homepage footer links to service
  pages. app/robots.ts (AI crawlers explicitly allowed on public pages), app/sitemap.ts, /llms.txt (app/llms.txt/route.ts),
  app/opengraph-image.tsx (1200×630), app/icon.svg, app/apple-icon.tsx. Add new public pages to SEO_PAGES (sitemap/llms follow).
  Google Search Console = DOMAIN property, verified by DNS TXT google-site-verification=… (Vercel DNS, 2026-11-04); sitemap
  submitted as the full URL https://almightypumps.com/sitemap.xml (a bare "sitemap.xml" is refused for domain properties).
  Bing Webmaster Tools imported from Search Console (2026-11-04). Google Business Profile not set up yet (optional).
- BRAND LOGO (2026-11-04, owner's design canvas https://claude.ai/artifact/WjwNiNkuWuiqEZMLrFvBPK): "AP" monogram (A = triangle
  20,175 120,20 120,175; P bowl path; orange chevron polyline 52,162 82,124 112,162 in #FF5A1F; glyph #F4F2EE on dark /
  #0E1116 on light) + wordmark "ALMIGHTY PUMPS" in Space Grotesk 700 (font added to the layout's Google Fonts link).
  Every `<span class="logo-mark">AP</span>` (landing markup, dashboard, admin, auth, public pages) now renders the monogram via
  CSS background data-URI in app/app.css ("Brand logo" block; light-theme variant). `src/components/BrandMark.tsx` (SVG) is used
  by app/apple-icon.tsx (dark square) and app/opengraph-image.tsx; app/icon.svg = dark rounded square + monogram.
- INVITE FRIENDS (2026-11-04, migration 0025, `src/server/referrals.ts`, `Invite.tsx` tile #invite, /admin/referrals
  `AdminReferrals.tsx`, /api/referrals, /api/admin/referrals): `users.referral_code` (7 chars, made on first use) + `referred_by`;
  /signup?ref=CODE (AuthForm keeps it 30 days in localStorage `ap_ref`, sends `ref`; `linkReferral` after register). Bonus when
  the friend's paid spend (captures except withdrawal) >= minSpend and email verified: `payReferrals` (sync-orders cron + on
  view), ledger kind `bonus:referral` (money created, not taken from the platform wallet), cap per inviter per 30 days, admin
  can cancel pending ones. app_settings `referrals` {enabled (default OFF), bonusKobo 500, friendBonusKobo 200, minSpendKobo
  3000, monthlyCap 30}; bonuses together can't exceed min spend. Terms default has an "Invite friends" section.
- P2P ad photos (migration 0026 `listing_images`, bytea, max 6 per ad, ≤500 KB, magic-byte checked; `src/server/listingImages.ts`):
  seller form uploads after save (POST /api/seller/listings/[id]/images {add|remove|cover}); served by /api/listings/images/[id]
  (immutable cache, any ad not removed). `imageUrlsSql` adds `images` to browse/myListings/review; `AdGallery` in Marketplace.tsx.
  FILE STORAGE (2026-11-05, migration 0028): Vercel Blob store `almightypumps-photos` (store_Qt2ieGp2NqoV6QGL, public, fra1,
  linked to the project → env BLOB_READ_WRITE_TOKEN in all environments). `@vercel/blob` pinned 2.4.0 (2.4.1+ pulls a vulnerable
  zod via @vercel/oidc). New photos upload to `<live|preview|local>/listing-photos/<photo uuid>.<ext>` (`listing_images.url`, data
  NULL); the client reads the photo id from the file name. Older DB photos are moved by `movePhotosToBlob` (sync-orders cron, 20
  per run); /api/listings/images/[id] 308-redirects to the Blob URL. Removing a photo deletes its file; removing an ad keeps the
  files (dispute evidence). CSP img-src allows https://*.public.blob.vercel-storage.com. Trade-in (sell desk) photos stay in the
  database on purpose (private: gift card codes). VERCEL_BLOB_API_URL points the library at a local mock in tests.
- P2P trade room (`TradeRoom.tsx`, sheet from "My trades" and the seller panel): steps, live countdown, buyer/seller actions,
  chat (GET/POST /api/market/trades/[id]/messages, polls 8 s), delivery details, timeline. Emails (`notifyTrade` in market.ts):
  seller on new order, buyer when marked delivered, other party on a chat message if the sender was quiet for 30 min.
- Business Documents (#docs, `Documents.tsx`, free, no server): invoice / receipt / CV forms with live preview, saved in
  localStorage `ap_docs_v1`, "Download PDF / Print" = window.print with @media print showing only `.doc-sheet`. CSS class is
  `.bdoc` (NOT `.doc`: landing.css uses `.doc` for a tilted card).
- FUND WALLET PAGE OPTIONS (2026-11-16, owner saw "bank transfer" on Flutterwave's checkout after switching automatic bank transfer
  off and asked for a switch, not removal): app_settings `checkout_options` {bankTransfer, ussd} (default both ON) →
  `startFunding` sends Flutterwave `payment_options` = card[,banktransfer][,ussd]. Admin → Payments to confirm, "Fund wallet page
  (Flutterwave)" (`AdminCheckoutOptions.tsx`, /api/admin/checkout-options). Card is always on.
- FUND WALLET MAIN SWITCH (2026-12-08, owner: "turn off the Flutterwave pay option until I set it up"): `checkout_options.enabled`
  (default ON; OFF on live since 2026-12-08). Off = the Fund wallet form is hidden on the dashboard (`payOnline` prop) and
  `startFunding` answers 503; manual bank transfer / crypto top-ups are separate and stay. Owner turns it on in Admin → Payments to
  confirm → "Fund wallet page (Flutterwave)" → "Fund wallet (pay online)". Live 2026-12-08 with the owner's yes.
- AUTOMATIC BANK TRANSFER (2026-11-04, owner chose "both", migration 0027 `virtual_accounts`, `src/server/bankTransfer.ts`,
  `BankTransfer.tsx` in the Wallet tab, `AdminBankTransfer.tsx` on /admin/payments, /api/wallet/bank-transfer {onetime|permanent|check},
  /api/admin/bank-transfer): Flutterwave POST /virtual-account-numbers. One-time = exact amount, no BVN, expires (~1h);
  permanent = BVN once (sent to Flutterwave, NEVER stored), one per customer. Webhook tx_ref AP-VA-/AP-VAP- →
  `handleTransferWebhook` re-verifies GET /transactions/{id}/verify, credits verified amount once (payments row
  `AP-VATX-<flwId>`, provider `flutterwave_transfer`, idempotency `flwtx:<id>`). "I've sent it" + sync-orders cron (recent one-time
  accounts) look up GET /transactions?tx_ref=. app_settings `bank_transfer` {enabled default OFF, permanent}. FLUTTERWAVE_BASE_URL
  env for local mocks. Flutterwave's transfer fee is the owner's (customer gets the full amount). Field names follow Flutterwave v3
  docs from memory: check `[webhook] flutterwave` logs on the first real transfer.
- SEND/RECEIVE A PACKAGE (tile renamed 2026-11-05 at owner's request; built 2026-11-05, owner's request; owner first asked for a "mock-up consignment" generator with fake tracking +
  editable status: DECLINED (fake-tracking/consignment scam tool) and built real courier delivery instead). Terminal Africa
  T-Ship API (`src/server/shipping.ts`, `src/core/shipping.ts` tested, migration 0029 `shipments` + holds purpose 'shipping').
  ANY country → ANY country from Terminal's GET /countries (cached daily in app_settings `shipping_countries`, Nigeria first;
  fallback list if the API fails); states per country GET /states?country_code (Nigeria = our `NG_STATES`; empty = free text);
  US ZIP / GB / CA postcode required; local phones get the country's dial code (`intlPhone(phone, cc, dial)`). Weight in g or kg
  (`weight` + `weightUnit`, converted to kg; 10 g–70 kg). Item value currency NGN only for Nigeria→Nigeria, else USD. Flow: POST /addresses ×2 + GET /packaging/default/terminal
  + POST /parcels → GET /rates/shipment?pickup_address&delivery_address&parcel_id&currency=NGN → offers stored on a 'quoted' row
  (price = cost × (1 + markup) rounded up to ₦50) → book: hold → POST /shipments/pickup {rate_id} → capture `revenue:shipping`
  (or release; out-of-funds → `alertSupplierFunds`). Tracking GET /shipments/track/{id} (sync-orders cron every 30 min per
  shipment + on public view after 10 min); cancel while 'booked' → POST /shipments/cancel + `refund:shipping`. Our tracking code
  `AP` + 8 chars. Public page /track (`TrackParcel.tsx`, API /api/parcels/track: NOT /api/track, which is the analytics beacon)
  shows only cities, carrier, events. Customer tile #ship (`SendPackage.tsx`), admin /admin/shipping (`AdminShipping.tsx`,
  markup default 15%, pause, cancel & refund, profit). app_settings `shipping` {enabled, markupBps}. Env
  TERMINAL_AFRICA_SECRET_KEY (sk_test_… → sandbox.terminal.africa, sk_live_… → api.terminal.africa), TERMINAL_AFRICA_BASE_URL for
  mocks. Field names from Terminal's public OpenAPI spec (jentic/jentic-public-apis) + open-source clients; docs site is blocked
  from the sandbox, so check `[terminal]` logs on the first real calls. CSP img-src now allows any https image (courier logos).
- ADMIN USERS (2026-11-05, owner asked for "all users with administrative functions"; migration 0030 `users.suspended_at/
  suspend_reason` + `admin_actions` log; `src/server/adminUsers.ts`, /admin/users `AdminUsers.tsx` (search name/email/phone/invite
  code, filters, 30 per page) → /admin/users/[id] `AdminUserDetail.tsx`; APIs /api/admin/users, /api/admin/users/[id]). Detail:
  wallet, totals (topped up, spent, withdrawn, earned), counts, inviter, 40 latest ledger lines, admin history. Actions (each logged):
  suspend (reason; bumps session_version + deletes trusted devices; `currentUser` returns null, login refused 403, /api/v2 refused),
  unsuspend, log out everywhere, make/remove admin (not self; keep ≥1 admin; needs confirmed email), mark email confirmed, edit
  name/phone, wallet add/remove (`adjust:credit` / `adjust:debit` via new `debitWallet`; reason shown to customer; idempotent per
  requestId; can't remove held money; never on your own wallet). Email/password can't be changed by admins.
- SERVICES ON/OFF (2026-11-05, owner's request; no migration): app_settings `services_off` {off: [ids]} (everything else on).
  Ids in `src/core/switches.ts` (`SWITCHES`: boost, verify, esim_us, esim_travel, giftcards, airtime, sell, ship, docs, invite, p2p;
  `hiddenTiles` hides the eSIM tile only when both eSIM kinds are off). `src/server/serviceSwitches.ts` (`offServices`,
  `setService`, `assertServiceOn` → 503 "X is unavailable right now"). Enforced in placeOrder (Boost web + /api/v2), POSTs of
  /api/verify, /api/esim/orders, /api/travel-esim, /api/gift-cards, /api/airtime, /api/sell, /api/shipping (quote/book; cancel
  still works), /api/market/listings and /listings/[id]/buy (p2p). Dashboard gets `off` prop: tiles hidden, opening a hidden
  screen by link shows "unavailable"; P2P tab hidden unless the customer has trades (open trades carry on). Admin
  /admin/switches (`AdminSwitches.tsx`, /api/admin/switches) = toggle per service. Shop categories still paused via /admin/shop.
  TILE ORDER (owner's request 2026-11-05): same page, "Order on the Services page" (position menu 1st/2nd… + ↑/↓, saves at once)
  → app_settings `services_order` {order: [tile ids incl. `shop-<slug>`]} (`tileOrder`/`saveTileOrder`); dashboard sorts live +
  shop tiles with `sortByOrder` (unplaced tiles keep default order after placed ones; "coming soon" tiles always last).
- SUPPORT CHAT (2026-11-05, migration 0032 `support_threads` (one per customer, unread_admin/unread_customer, open/closed)
  + `support_messages`; `src/server/support.ts`, `SupportChat.tsx` = floating "Help" button on the dashboard (dot when support
  replied; `#support` opens it; polls 8 s while open, peeks every 60 s), /admin/support `AdminSupport.tsx` (unread first, Open/Solved/All,
  search, reply, mark as solved, link to customer page; menu Customers, badge `support`, Admin Home todo). APIs /api/support
  (GET, ?peek=1, POST {body}; rate limit `support` 40/h), /api/admin/support (GET inbox, POST {userId, body}), /api/admin/support/[id]
  (reply|close|reopen). Emails: admins when a customer writes and the inbox for them was read; customer when an admin replies and
  they had read the previous reply (no email storm).
- ORDER ALERT EMAILS (2026-11-05, `src/server/customerAlerts.ts` `alertCustomer`, fire-and-forget via `sendNotice`): pending (supplier
  out of money), completed/partial/refunded Boost (not for /api/v2 reseller orders), gift cards, airtime, travel eSIMs, US eSIM
  deliver/refund, shop manual orders, withdrawals paid/rejected, packages waiting/booked/delivered/cancelled. Customer can turn them off
  in Settings → Notifications (`users.notify_orders`, /api/me/settings type "alerts"). Needs RESEND_API_KEY to actually send.
- ADMIN EMAILS FOR EVERY BADGE (2026-11-05, owner's request): `src/server/adminAlerts.ts` `alertAdmins` (fire-and-forget, all
  admins, link to the admin page, adds customer name/email + amount): withdrawal requested, dispute opened, US eSIM order, shop manual
  order, seller application, ad needing review (new, or edited into review). `alertStuckInstantOrders` in the sync-orders cron (one
  email per newly stuck batch; app_settings `stuck_alerted` {upTo}). Payments, sell desk, support, supplier top-ups have their own emails.
  BADGES CLEAR AT ONCE: `api()` in src/components/api.ts fires window event `ap:admin-counts` after any admin POST (or opening a
  support conversation); AdminShell refetches counts then, every 30 s and when the tab becomes visible.
- NAME CHANGES + WITHDRAWAL NAME MATCH (2026-11-05/08, owner's request; migration 0033_name_changes): customers can't edit their
  name (Profile name is read-only; `updateProfile` refuses it). Settings → "Change my name" (`NameChange.tsx`) sends a request (new
  name, reason, up to 4 document photos in `kyc_files`, private) → /admin/name-changes (`AdminNameChanges.tsx`, menu Customers, badge
  `nameChanges`, Admin Home todo, alertAdmins): Approve (name changes) / Ask for more info (customer replies with text + photos in
  Settings) / Reject; customer emailed each time. `src/server/nameChanges.ts`, /api/me/name-change {request|reply|cancel} (rate limit
  `nameChange`), /api/admin/name-changes, admin-only /api/admin/name-changes/files/[id]. WITHDRAWALS (owner chose "bank name check only",
  NO ID upload/identity step, 2026-11-08): `lookupAccountName` (Flutterwave POST /accounts/resolve; "invalid" only on a clear 4xx
  account error; null = couldn't check) → bank name (or the typed name if unchecked) must `namesMatch` (`src/core/names.ts`, tested:
  order-free, titles ignored, ≥2 full words shared, every word of the shorter in the longer) the customer's name; stored in
  withdrawals.bank_account_name / name_check (match|unchecked; admin queue tags it). Neon DEV still has an unused `identity_checks`
  table and users.identity_status/identity_verified_at from a first draft of 0033 (identity-photo step, dropped at the owner's request);
  harmless, can be dropped. `decodeImage` lives in src/server/images.ts; `shrink` in dashboard/photos.ts.
- CRYPTO WALLET (2026-11-08, owner's request): owner wants customers to hold/trade bitcoin. Claude declined a self-held wallet and a
  manual on-site "BTC balance" (custody of customers' crypto needs SEC registration in Nigeria; hack/price risk on the owner). Owner
  chose a LICENSED PARTNER wallet (separate site, e.g. wallet.almightypumps.com, linked from Almighty Pumps; Busha Business first
  choice (public docs at docs.busha.io), Quidax second). Owner is applying; build only after they confirm per-customer wallets/
  sub-accounts, BTC deposit+withdraw to outside wallets, and sandbox keys (in Vercel, never in chat). "Get paid in bitcoin to my own
  address" on gift card sales was offered; owner said wait for the partner wallet.
- WEBSITE TEMPLATES (2026-11-08, owner's request): WordPress block themes in `website-templates/` (own generator, not part of the
  Next app; `node website-templates/build.mjs --shots` → dist/<slug>.zip + screenshots; see its README). Owner chose 5: Startup (Ignite,
  `ap-ignite`, done first), Small business, Restaurant, Real estate, Delivery company; plus a "We set it up for you" manual shop product. CUSTOMER AREA in every theme (shared, lib/theme.mjs): header [ap_account_link] (Log in / My account), [ap_account] (WooCommerce My account if active, else wp_login_form + simple panel), [ap_signup], full-page patterns "My account page" (slug my-account) + "Sign up page" (slug sign-up), WooCommerce + log-in screen styled, admin bar hidden for customers.
  theme.json v2 (WP 6.4+), patterns + full-page patterns, bundled OFL fonts, own SVG art. WordPress can't be run in this sandbox
  (wordpress.org blocked; running WP from npm was refused by the safety check), so the owner tests zips at playground.wordpress.net.
  Delivery template must NOT include fake tracking (same rule as the declined consignment tool).
- WHATSAPP AGENT (2026-11-09, owner's request: "help + buy", AI, Meta WhatsApp Cloud API; migration 0035): `src/server/whatsapp.ts`
  (config app_settings `whatsapp_agent` {enabled default OFF, businessNumber, dailyBudgetUsd 5, graphVersion v23.0}, webhook
  GET verify (verify token = HMAC of SESSION_SECRET, shown in admin) / POST signed X-Hub-Signature-256 with WHATSAPP_APP_SECRET,
  processed in `after()`; dedupe by wa_id; linking: Settings → WhatsApp (`WhatsAppLink.tsx`, /api/me/whatsapp) gives a 6-char
  code (15 min, hashed) → customer sends "LINK CODE"; "UNLINK"; OR connect inside WhatsApp (owner's yes 2026-11-09): an unlinked
  number sends just its account email (`asEmail`) → same reply whether or not the account exists, a 6-digit code is emailed
  (only verified, unsuspended accounts; limits `whatsappEmail` 3/h per email + `whatsappLink` per number; stored in
  whatsapp_chats.pending as {kind:"link"}, 10 min, 5 tries) → customer types it (`asSixDigits`) → linked; every new link
  emails the account owner "WhatsApp connected" with how to unlink. Needs RESEND_API_KEY), `src/server/whatsappAgent.ts` (Claude `claude-opus-5-5`, effort
  low, beta server-side fallbacks "default", cached system prompt, per-customer context as a mid-conversation system message,
  last 16 turns in whatsapp_chats.history; tools: find_boost_services, contact_support (→ support chat), and for linked
  numbers get_account, recent_orders, airtime_options, find_gift_cards, travel_esim_options, prepare_purchase). SAFETY: the AI
  only PREPARES (price + balance checked, stored in whatsapp_chats.pending, 10 min); a plain YES/NO (`isYes`/`isNo` in
  `src/core/whatsapp.ts`) is handled by CODE, which takes the pending row atomically and calls buyTopup/placeOrder/buyGiftCard/
  buyTravelEsim at that exact price. Gift card codes / eSIM QR never sent in chat (website Orders). Limits `whatsapp` 20/10min,
  `whatsappDay` 200, `whatsappLink` 8/h, `buy`; daily AI budget (whatsapp_ai_usage, Lagos day; over → website message + admin email).
  Admin /admin/whatsapp (`AdminWhatsApp.tsx`): switch, number, budget, setup checklist (webhook URL + verify token), messages, 14 days.
  Env (Vercel): ANTHROPIC_API_KEY, WHATSAPP_ACCESS_TOKEN (System User, permanent), WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET;
  WHATSAPP_GRAPH_URL / ANTHROPIC_BASE_URL for local mocks. Privacy default lists Meta + Anthropic, but LIVE has an edited
  legal_privacy (2026-11-04), so the owner must add those lines in Admin → Legal pages. Neon dev and main both have 0035 (main 2026-11-12, owner's yes).
- Insights: `src/components/Tracker.tsx` beacons each page and dashboard #section to
  `/api/track` → `site_events` (anonymous cookie id, no IP/UA stored). Section names come
  from `src/core/analytics.ts` (add new pages there). Queries in `src/server/insights.ts`.
- HOMEPAGE TIDY (2026-11-15, owner's request "remove repetitive words/placeholders, rearrange buttons"): removed the side section
  dots, the HUD corner labels, the repeating ticker, all small-caps eyebrows, "Scroll to enter" and the example P2P table with made-up
  sellers (and its Buy/Sell toggle code in effects.ts). Header: Services / How it works / Pricing / API + Log in + Sign up (one row on
  phones). Hero: Create free account + Log in, then quick links to each service page + All services. Services rail = 8 real services,
  each with one action to its page. Final CTA: Create free account + Log in. Footer links fixed (no duplicate #escrow links).
  Edit the copy in `src/landing/markup.ts` (one JSON string).
- RESELLER API OFF (2026-11-16, owner: "not ready to give out API"): new switch `api` in `src/core/switches.ts`, in `DEFAULT_OFF`
  (off until the admin switches it on in /admin/switches; stored as services_off.on). Off = /api/v2 answers 503 "The API is not
  available right now.", POST /api/keys refused, Settings hides the API keys section. Homepage API section, nav link and footer link
  removed; smm-panel-nigeria SEO page and /llms.txt no longer promise an API (FAQ says "coming"). Turning it back on: switch +
  re-add homepage/SEO copy.
- `src/landing/` homepage markup + effects ported from the approved prototype. Copy rewritten 2026-11-04 for the
  real services (Boost Account, Verification codes, US eSIMs, P2P escrow, Reseller API; hero "Boost. Verify. Trade.";
  pricing = free account / pay per order / 7% seller fee; ticker = real highlights, no fake activity). Don't advertise
  unbuilt products (Mockup Studio, documents, templates) there until they exist. Performance (2026-11-03):
  text renders over a static `.scene-fallback` gradient; three.js is imported only after `load` +
  idle; scene built in stages (nebula+orb → shards/gates/dust/grid → bloom), each its own task;
  adaptive quality drops bloom → resolution → 30fps if frames > 34ms; weak devices / data saver /
  reduced motion keep the gradient. `performance.mark('ap:*')` timings. Fonts load non-blocking.
- `drizzle/*.sql` migrations, applied in order by `scripts/migrate.mjs` (tracked in `_migrations`);
  `src/server/db/schema.ts` mirrors them. New schema change = new numbered file + schema.ts.
- `scripts/migrate.mjs`, `scripts/seed.mjs`.
- Instant API products (2026-11-04, migration 0020, pay-on-delivery: hold → provider → capture `revenue:<kind>` / release):
  - Reloadly client `src/server/reloadly.ts` (OAuth per audience; RELOADLY_ENV sandbox|live, default live on production and
    sandbox elsewhere, auto-falls back to the other mode if the keys are refused; RELOADLY_MOCK_URL for local tests).
    Gift cards `src/server/giftCards.ts` + `GiftCards.tsx` (#giftcards, "Gift Cards & Subscriptions" tile now live): catalogue
    in `gift_products` synced daily for app_settings `gift_cards.countries` (default US, GB, CA, NG), markup default 15%,
    codes stored encrypted (secretBox) in `gift_orders.codes_enc`. Airtime/data `src/server/airtime.ts` + `Airtime.tsx`
    (#airtime, Nigeria only, MTN/Airtel/Glo/9mobile; operators cached 6h in app_settings `airtime_operators`; markups
    default 0% = face value, Reloadly discount is the profit) in `topup_orders`.
  - eSIM Access client `src/server/esimaccess.ts` (HMAC-SHA256 RT-Signature; ESIMACCESS_BASE_URL for mocks). Travel eSIMs
    `src/server/travelEsim.ts` + `TravelEsim.tsx`: eSIMs tab now has two chips, "Travel data · instant" (default) and
    "US phone line" (the manual `Esim.tsx`). Packages in `travel_packages` synced daily, markup default 150%, live price
    re-checked before each order; QR generated from the LPA; usage check.
  - Pricing maths in `src/core/instant.ts` (tested). Admin: /admin/instant (`AdminInstant.tsx`, /api/admin/instant) with tabs
    for markups, pause, provider balance, catalogue sync, star/hide, recent orders, "Check / refund" for stuck ones.
    The sync-orders cron sweeps pending orders of all three. CSP img-src allows https://*.reloadly.com (gift card logos).
  - API notes: `docs/integrations-reloadly-esimaccess.md` (docs sites are blocked from the sandbox; field names verified
    only against public client code; check runtime logs `[giftcards]`, `[airtime]`, `[esimaccess]`, `[reloadly]`).

## Infrastructure state (as of 2026-11-03)
- GitHub: `Here001/Almightypumps` (private). `main` = LIVE (fast-forwarded to dev 55d73ca, then 130dee2 provider tools, cdd5cf6 eSIMs,
  757c38f login security, 8e08ee4 legal pages/homepage copy/support@, e42f52c gift cards/airtime/travel eSIMs + email codes, then forgot password + bank/crypto top-ups + admin redesign + supplier-out-of-money queue + sell gift cards & crypto + turn-off-by-price tool + phone comfort + SEO pages + brand logo + invites/ad photos/trade room/documents/7% fee (2026-11-04) + bank transfer/photo storage/Send-Receive a Package/admin users/wallet collapse + services on/off + tile order + no-auto-refund supplier waits + support chat + order alert emails + admin emails for every badge (2026-11-05) + name-change approval + withdrawal bank-name check (2026-11-08) + security limits/quotas/cost control (2026-11-09) + Services tile descriptions/Help button + WhatsApp agent (off) + Impeccable design pass (2026-11-12) + homepage tidy + reseller API off + negotiable offers, Fund wallet switches, admin tabs, Track/Chat buttons, cancel/report/dispute, My trades switch + sections (2026-11-16) + pentest hardening (2026-11-17) + free eSIM phone check, QR upload with our logo + install guide (2026-11-24) + eSIM state question, emails from support@ with a cleaner layout (2026-12-03) + virtual dollar cards, switched off (2026-12-05), each with the owner's yes); `dev` = day-to-day work. Promote later changes only with an explicit yes.
- Neon: project **almighty-pumps** (`jolly-dust-18900048`, AWS eu-central-1).
  PLAN: Free plan ran out of compute on 2026-11-12 (crons keep both branches awake 24/7); owner upgraded the org to the paid
  Launch plan the same day. Live compute autoscaling is 0.25–8 CU (cost can be capped by lowering the max; ask the owner first).
  - `main` branch (`br-bitter-feather-ba9z9jv8`): PRODUCTION. Set up 2026-11-04 with owner's yes: 0000–0016
    applied (schema identical to dev), platform wallet created. Config copied from dev: Owlet provider (markup 60%),
    min order ₦1,000, sms_verify markup 200% + fixed prices (WhatsApp ₦4,500, Facebook ₦4,000, Telegram ₦3,500),
    usd auto, Instagram Likes/Live viewers 100% rules. NOT copied: dev's P2P category renamed "Accounts"
    (account sales are blocked); live keeps "Digital products". Re-star 3 TikTok follower services
    (Owlet ids 8277, 24221, 8619) after the first live sync. No users yet (owner signs up, then promote to admin).
  - `dev` branch (`br-dawn-silence-ban4sxrz`): 0000–0041 applied (main: up to 0041; 0040 applied 2026-12-05 with owner's yes; 0041 = Sudo card provider, on main 2026-12-05 with owner's yes). Provider "Owlet"
    (`https://the-owlet.com/api/v2`, WITH the hyphen; theowlet.com is a different site, NGN, key env `SMM_PROVIDER_1_KEY`, markup 50%, owner
    adjusts it in /admin/providers). Owner's admin account: femiotedola227@gmail.com (signed up on the
    preview 2026-11-03; preview signup, DB and tracking confirmed working).
  - Database name `almighty_pumps`. Use the pooled connection string (host contains `-pooler`).
  - The owner's other Neon projects (Living_Settlement, the-living-world-development)
    belong to a different project. Don't touch them.
- Vercel: team `otedola` (`team_F7GOonVg8RPk8y5ozzjWEsTN`), Hobby plan. Project
  `almightypumps` (`prj_Dn7OhM629JfEts2fr3LVipba0jvc`), linked to the GitHub repo,
  framework Next.js, Node 22, region fra1. Preview env vars set (DATABASE_URL to Neon `dev`,
  DATABASE_SSL, SESSION_SECRET, CRON_SECRET); FLUTTERWAVE_WEBHOOK_HASH; owner adds
  FLUTTERWAVE_SECRET_KEY (test key) and SMM_PROVIDER_1_KEY. Production env vars set 2026-11-04: DATABASE_URL (Neon main pooled),
  DATABASE_SSL, SESSION_SECRET + CRON_SECRET (fresh, different from preview; CRON_SECRET is "encrypted" so the
  owner can copy it for cron-job.org), APP_URL=https://almightypumps.com; owner added FLUTTERWAVE_SECRET_KEY (live),
  FLUTTERWAVE_WEBHOOK_HASH (owner's own value, must match Flutterwave LIVE webhook) and SMM_PROVIDER_1_KEY;
  TEXTVERIFIED_* already there.
- Domain: `almightypumps.com` had lapsed; RE-REGISTERED through Vercel 2026-11-04 (team otedola, $12.03/yr,
  auto-renew on, expires 2027-11-04, registrant Olorunfemi Otedola / Almighty Pumps). DNS is on Vercel
  (ns1/ns2.vercel-dns.com), so records are managed in Vercel. Attached to the project 2026-11-04 (production;
  www redirects 308 to the apex). The cloud sandbox can't resolve the live domain, so the owner checks it. Email: owner chose Zoho Mail (hello@, support@); Zoho (US datacenter, accounts.zoho.com)
  records added in Vercel DNS 2026-11-04: verification TXT, MX mx/mx2/mx3.zoho.com (10/20/50), SPF
  `v=spf1 include:zohomail.com ~all`. Verified in Zoho Mail Admin (old org "VirtualOffice" from ~2021);
  hello@almightypumps.com created 2026-11-04. DKIM TXT `zmail._domainkey` (1024-bit) added 2026-11-04. Owner wants P2P ON at launch (told about the licensed-escrow-partner risk). Flutterwave Test webhook points at the dev preview (with the Vercel
  automation-bypass query param); Live webhook untouched until launch.
- Cron: Hobby only allows daily crons, so `vercel.json` has no `crons` (deploys are refused
  otherwise). The jobs are `GET /api/cron/sync-orders` (every 5 min) and
  `GET /api/cron/escrow` (every 15 min), called with `Authorization: Bearer <CRON_SECRET>`.
  Owner chose **cron-job.org** (2026-11-03); do not re-add `crons` to `vercel.json`.
  Preview jobs call `https://almightypumps-git-dev-otedola.vercel.app` and also send
  `x-vercel-protection-bypass: <automation bypass secret>` (Vercel deployment protection;
  secret is in Vercel > Settings > Deployment Protection, note "cron-job.org scheduler").
  Both preview jobs confirmed working 2026-11-03 (escrow job had been auto-disabled after 302s because
  its bypass header was missing; owner fixed it). A 302 from a job = missing/wrong bypass header.
  At launch, add two more jobs for the production domain with the production CRON_SECRET
  (production domain is not behind Vercel login, so no bypass header).

## Build status
First real build done 2026-11-03: `npm install`, `npm run typecheck`, `npm run lint`,
`npm run build` and `npm test` (21/21) all pass on `dev`. `package-lock.json` is committed.
API routes that read the database must export `dynamic = "force-dynamic"` so the build
never tries to prerender them.
Upgraded 2026-11-03 for security (Next 14 no longer gets fixes): Next 15.5, React 19,
drizzle-orm 0.45, zod 4; `postcss` pinned via `overrides`. `npm audit --omit=dev` is clean.
Next 15 rules: route `params` is a Promise (`const { id } = await params`) and
`cookies()` must be awaited. Remaining audit findings are ESLint 8 dev tooling only;
moving to ESLint 9 / Next 16 is a later job.

## Next tasks, in order
1. ~~Install, type-check, build and fix. Commit to `dev`.~~ Done.
2. ~~Create the Vercel project~~ Done; owner still to add Flutterwave test key and SMM key. Preview env vars:
   `DATABASE_URL` (Neon dev pooled), `DATABASE_SSL=true`, `SESSION_SECRET`, `CRON_SECRET`
   (generate fresh: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`),
   `FLUTTERWAVE_SECRET_KEY` (owner pastes test key), `FLUTTERWAVE_WEBHOOK_HASH`, `SMM_PROVIDER_1_KEY` (owner pastes).
3. ~~Verify the preview~~ Done: signup, Owlet sync (14.8k services), Flutterwave test top-up
   (₦1,000 credited once, 2026-11-03), cron-job.org sync job running. Webhook delivery not yet
   confirmed: look for `[webhook] flutterwave` in runtime logs (Hobby keeps 1 hour).
   Owlet's API has NO recommended flag (only `mode`/`proof`/`targetable` on 179 in-house
   services); owner chose (2026-11-03) to star manually in /admin/services.
4. Admin panel (`/admin`): ~~Insights~~, ~~providers (markup, sync, balance, pause)~~ done;
   ~~seller verification queue~~ done; ~~disputes, withdrawals, platform wallet~~ done 2026-11-03.
5. Marketplace pages: browse (Bybit P2P-style table, Buy/Sell toggle), listing detail,
   post an ad, trade room (timer, steps, chat, release/dispute), my trades.
6. ~~Rate limiting on auth, funding and order routes.~~ Done 2026-11-03.
7. Mockup Studio, document generator, website templates.

## Going live checklist (owner approval required at each step)
Run the `drizzle/*.sql` migrations on Neon `main`; add Production env vars (live Flutterwave key: the owner also ticked Production when adding the
TEST key and SMM key, so replace FLUTTERWAVE_SECRET_KEY's Production value with the live key,
new webhook hash); set the Flutterwave **Live** webhook to `https://<domain>/api/webhooks/flutterwave`
(it currently points at an old WooCommerce site on almightypumps.com, which the owner
confirmed is no longer in use, so replace it; use a new live secret hash); add the two production
cron-job.org jobs (see Cron above); merge `dev` into `main`.
Legal: escrow should run through a licensed partner in Nigeria before real money.
