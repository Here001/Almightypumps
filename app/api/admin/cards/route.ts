import { z } from "zod";
import { getDb } from "@/server/db";
import { requireAdmin } from "@/server/auth";
import { body, route } from "@/server/http";
import { adminCards, adminSettleOp, saveCardConfig } from "@/server/vcards";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const GET = route(async () => {
  await requireAdmin();
  return adminCards(getDb());
});

const schema = z.union([
  z.object({ settle: z.string().uuid(), outcome: z.enum(["happened", "didnt"]), providerCardId: z.string().max(80).optional() }),
  z.object({
    config: z.object({
      markupBps: z.number(), createFeeKobo: z.number(), fundFeeBps: z.number(), refundCutBps: z.number(),
      minUsdCents: z.number(), maxUsdCents: z.number(), maxCards: z.number(), debitCurrency: z.enum(["USD", "NGN"]), provider: z.enum(["flutterwave", "sudo"]),
    }).partial(),
  }),
]);

export const POST = route(async (req: Request) => {
  await requireAdmin();
  const input = await body(req, schema);
  if ("settle" in input) return adminSettleOp(getDb(), input.settle, input.outcome, input.providerCardId);
  return saveCardConfig(getDb(), input.config);
});
