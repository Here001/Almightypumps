import { getDb } from "@/server/db";
import { requireUser } from "@/server/auth";
import { route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { cardBalance, cardDetails, cardTransactions } from "@/server/vcards";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** ?view=balance (default) | details (card number: rate-limited, never cached) | transactions */
export const GET = route(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  const db = getDb();
  const view = new URL(req.url).searchParams.get("view");
  if (view === "details") { await rateLimit(db, "cardDetails", user.id); return cardDetails(db, user.id, id); }
  if (view === "transactions") return cardTransactions(db, user.id, id);
  return cardBalance(db, user.id, id);
});
