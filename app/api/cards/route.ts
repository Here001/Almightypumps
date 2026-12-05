import { z } from "zod";
import { usdToCents } from "@/core/vcards";
import { getDb } from "@/server/db";
import { requireUser } from "@/server/auth";
import { badRequest } from "@/server/errors";
import { body, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { assertServiceOn } from "@/server/serviceSwitches";
import { cardsOverview, closeCard, createCard, fundCard, saveHolder, setFrozen } from "@/server/vcards";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => {
  const user = await requireUser();
  return cardsOverview(getDb(), user.id);
});

const usd = z.union([z.string().max(12), z.number()]);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("holder"), firstName: z.string().max(60), lastName: z.string().max(60), dob: z.string().max(10), gender: z.string().max(1), title: z.string().max(4), phone: z.string().max(20),
    address: z.string().max(120).optional(), city: z.string().max(60).optional(), state: z.string().max(60).optional(), postalCode: z.string().max(10).optional(), bvn: z.string().max(14).optional() }),
  z.object({ action: z.literal("create"), amount: usd }),
  z.object({ action: z.literal("fund"), cardId: z.string().uuid(), amount: usd }),
  z.object({ action: z.enum(["freeze", "unfreeze", "close"]), cardId: z.string().uuid() }),
]);

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const db = getDb();
  const input = await body(req, schema);
  // Freezing and closing always work, even when the service is switched off: a customer must be able to stop their card.
  if (input.action === "freeze") return setFrozen(db, user.id, input.cardId, true);
  if (input.action === "close") { await rateLimit(db, "cardOp", user.id); return closeCard(db, user.id, input.cardId); }
  await assertServiceOn(db, "cards");
  await rateLimit(db, "cardOp", user.id);
  if (input.action === "holder") { const { action: _a, ...h } = input; void _a; return saveHolder(db, user.id, h); }
  if (input.action === "unfreeze") return setFrozen(db, user.id, input.cardId, false);
  if (input.action !== "create" && input.action !== "fund") throw badRequest("Unknown action.");
  const cents = usdToCents(input.amount);
  if (cents === null) throw badRequest("Enter a dollar amount, like 25 or 25.50.");
  return input.action === "create" ? createCard(db, user.id, cents) : fundCard(db, user.id, input.cardId, cents);
});
