import { rejectSuggestion } from "@/lib/learning";

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action === "dismiss") {
    await rejectSuggestion(id);
  }
  return Response.json({ ok: true });
}
