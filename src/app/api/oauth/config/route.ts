import { configuredOAuthProviders } from "@/lib/oauth";

export async function GET() {
  return Response.json({ providers: configuredOAuthProviders() });
}
