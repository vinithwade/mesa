/** Client-safe subset of the OAuth configuration (no secrets, no server imports). */
export const OAUTH_PROVIDERS = ["instagram", "x", "linkedin"] as const;

export type OAuthPlatform = (typeof OAUTH_PROVIDERS)[number];

export function isOAuthPlatform(value: string): value is OAuthPlatform {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}
