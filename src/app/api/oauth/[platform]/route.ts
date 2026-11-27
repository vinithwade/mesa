import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getOAuthConfig, buildAuthorizeUrl, isOAuthPlatform, type InstagramFlow } from "@/lib/oauth";

type RouteParams = { params: Promise<{ platform: string }> };

const STATE_TTL_MS = 10 * 60 * 1000;

export async function GET(request: NextRequest, context: RouteParams) {
  const { platform } = await context.params;
  if (!isOAuthPlatform(platform)) {
    return NextResponse.json({ error: "Unknown provider." }, { status: 404 });
  }

  const requestedFlow: InstagramFlow =
    platform === "instagram" && new URL(request.url).searchParams.get("flow") === "facebook"
      ? "facebook"
      : "instagram";
  const config = getOAuthConfig(platform, requestedFlow);
  if (!config) {
    return NextResponse.json(
      { error: `${platform} OAuth is not configured. Add the client ID and secret to .env.` },
      { status: 503 },
    );
  }

  const state = randomBytes(24).toString("hex");
  const verifier = platform === "x" ? randomBytes(32).toString("base64url") : undefined;
  const challenge = verifier ? createHash("sha256").update(verifier).digest("base64url") : undefined;

  await db.oauthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.oauthState.create({
    data: {
      state,
      flow: platform === "instagram" ? requestedFlow : "default",
      verifier,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });

  const authorizeUrl = new URL(buildAuthorizeUrl(platform, config, state, challenge));
  if (platform === "instagram" && requestedFlow === "instagram") {
    authorizeUrl.searchParams.set("enable_fb_login", "false");
  }
  return NextResponse.redirect(authorizeUrl.toString());
}
