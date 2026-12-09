import { searchSuggestions } from "@/server/catalog/service";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.slice(0, 80) ?? "";
  const user = await getCurrentUser();
  const history =
    user && q.length < 2
      ? (await db.searchHistory.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20, select: { query: true } }))
          .map((h) => h.query)
          .filter((v, i, a) => a.indexOf(v) === i)
          .slice(0, 6)
      : [];
  const s = await searchSuggestions(q);
  return Response.json({ ...s, history }, { headers: { "Cache-Control": "private, max-age=30" } });
}
