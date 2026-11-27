"use client";

import { AlertCircle, Check, Copy, ExternalLink, Loader2, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { PlatformBadge } from "@/components/platform-badge";
import { cn } from "@/lib/cn";
import { PLATFORM_INFO, PLATFORMS, type PlatformKey } from "@/lib/platforms";
import type { OAuthPlatform } from "@/lib/oauth-client";
import type { AccountView } from "@/lib/types";

type Props = {
  accounts: AccountView[];
  oauthProviders: OAuthPlatform[];
  onClose: () => void;
  onChanged: () => void | Promise<void>;
  notify: (message: string) => void;
};

export function AccountDialog({ accounts, oauthProviders, onClose, onChanged, notify }: Props) {
  const [platform, setPlatform] = useState<PlatformKey>("instagram");
  const [label, setLabel] = useState("");
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const info = PLATFORM_INFO[platform];
  const oauthAvailable = oauthProviders.includes(platform as OAuthPlatform);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, label: label || undefined, credentials }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not connect the account.");
      notify(data.account?.label ? `${data.account.label} connected.` : `${info.name} connected.`);
      setLabel("");
      setCredentials({});
      await onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect the account.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await fetch(`/api/accounts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    notify("Account removed.");
    await onChanged();
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line-strong bg-surface shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 className="text-base font-semibold text-ink">Connections</h2>
            <p className="text-xs text-ink-3">Real accounts only — every credential is verified with the provider.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-6 p-6">
          <section>
            <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-ink-3">Connected accounts</h3>
            {accounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-3">
                No accounts yet. Connect one below to start receiving real messages.
              </div>
            ) : (
              <div className="space-y-2">
                {accounts.map((account) => {
                  const webhookUrl = `${origin}/api/webhooks/${account.platform}`;
                  return (
                    <div key={account.id} className="flex items-center gap-3 rounded-xl border border-line bg-hover-subtle px-3 py-3">
                      <PlatformBadge platform={account.platform} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-ink">{account.label}</span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-medium",
                              account.status === "connected" && "bg-success/10 text-success",
                              account.status === "error" && "bg-danger/10 text-danger",
                            )}
                          >
                            {account.status}
                          </span>
                        </div>
                        {account.lastError ? (
                          <p className="mt-0.5 truncate text-xs text-danger/80" title={account.lastError}>{account.lastError}</p>
                        ) : PLATFORM_INFO[account.platform].mode === "webhook" ? (
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-3">
                            <span className="truncate font-mono">{webhookUrl}</span>
                            <button
                              onClick={() => {
                                navigator.clipboard?.writeText(webhookUrl);
                                notify("Webhook URL copied.");
                              }}
                              className="rounded p-1 hover:bg-hover hover:text-ink"
                              aria-label="Copy webhook URL"
                            >
                              <Copy size={12} />
                            </button>
                          </div>
                        ) : (
                          <p className="mt-0.5 text-xs text-ink-3">Polled by /api/sync</p>
                        )}
                      </div>
                      <span className="hidden text-xs text-ink-3 sm:block">{account.conversationCount} chats</span>
                      <button onClick={() => remove(account.id)} className="rounded-lg p-2 text-ink-3 hover:bg-danger/10 hover:text-danger" aria-label="Remove account">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line bg-hover-subtle p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink">
              <Plus size={15} /> Add an account
            </h3>
            <p className="mb-4 text-xs leading-relaxed text-ink-3">{info.setupNote}</p>

            {oauthAvailable && (
              <div className="mb-5 rounded-xl border border-accent/25 bg-accent/[0.06] p-3">
                <p className="mb-2 text-[11px] font-medium text-accent-text">Recommended: sign in with {info.name}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setOauthBusy(true);
                      window.location.assign(new URL(`/api/oauth/${platform}`, window.location.origin).toString());
                    }}
                    disabled={oauthBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-60"
                  >
                    {oauthBusy ? <Loader2 size={15} className="animate-spin" /> : <ExternalLink size={15} />}
                    {oauthBusy ? "Opening sign-in…" : `Continue with ${info.name}`}
                  </button>
                  {platform === "instagram" && (
                    <button
                      type="button"
                      onClick={() => {
                        setOauthBusy(true);
                        window.location.assign(new URL("/api/oauth/instagram?flow=facebook", window.location.origin).toString());
                      }}
                      disabled={oauthBusy}
                      className="text-xs text-accent-text hover:text-ink disabled:opacity-60"
                    >
                      Use a linked Facebook Page instead
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
                  You will be redirected to the provider, then returned here automatically. Tokens are stored encrypted.
                </p>
              </div>
            )}

            <p className="mb-3 text-[11px] font-medium text-ink-2">
              {oauthAvailable ? "Or paste credentials manually" : "Paste credentials"}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-ink-2">Label (optional)</span>
                <input
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Detected from account"
                  className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-3 focus:border-accent/60"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-ink-2">Platform</span>
                <select
                  value={platform}
                  onChange={(event) => {
                    setPlatform(event.target.value as PlatformKey);
                    setLabel("");
                    setCredentials({});
                    setError(null);
                  }}
                  className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-ink outline-none focus:border-accent/60"
                >
                  {PLATFORMS.map((key) => (
                    <option key={key} value={key}>{PLATFORM_INFO[key].name}</option>
                  ))}
                </select>
              </label>
              {info.fields.map((field) => (
                <label key={field.key} className={cn("block", field.key === "accessToken" && "sm:col-span-2")}>
                  <span className="mb-1 block text-[11px] font-medium text-ink-2">{field.label}</span>
                  <input
                    type={field.secret ? "password" : "text"}
                    value={credentials[field.key] ?? ""}
                    onChange={(event) => setCredentials((current) => ({ ...current, [field.key]: event.target.value }))}
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 font-mono text-sm text-ink outline-none placeholder:text-ink-3 focus:border-accent/60"
                  />
                  {field.help && <span className="mt-1 block text-[10px] text-ink-3">{field.help}</span>}
                </label>
              ))}
            </div>

            {error && (
              <p className="mt-3 flex items-center gap-2 text-xs text-danger"><AlertCircle size={14} /> {error}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={connect}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                Verify & save
              </button>
              <a href={info.docs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-accent-text hover:text-ink">
                Setup docs <ExternalLink size={12} />
              </a>
              <span className="text-[10px] text-ink-3">Nothing is saved if verification fails.</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
