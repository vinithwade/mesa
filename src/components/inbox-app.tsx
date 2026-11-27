"use client";

import Image from "next/image";
import {
  AlertCircle,
  ArrowLeft,
  CheckCheck,
  Inbox,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccountDialog } from "@/components/account-dialog";
import { PlatformBadge } from "@/components/platform-badge";
import { cn } from "@/lib/cn";
import type { OAuthPlatform } from "@/lib/oauth-client";
import { PLATFORM_INFO, PLATFORMS, type PlatformKey } from "@/lib/platforms";
import {
  getServerThemeSnapshot,
  getThemeSnapshot,
  setTheme,
  subscribeTheme,
  type Theme,
} from "@/lib/theme";
import type { AccountView, ConversationView, MessageView } from "@/lib/types";

type Thread = {
  id: string;
  title: string;
  platform: PlatformKey;
  accountLabel: string;
  unread: number;
  messages: MessageView[];
};

type Suggestion = {
  id: string;
  text: string;
  language: string | null;
  tone: string | null;
};

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as T;
}

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function shortTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  if (now.getTime() - date.getTime() < 6 * 86_400_000) {
    return date.toLocaleDateString(undefined, { weekday: "short" });
  }
  return date.toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
}

export function InboxApp() {
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [oauthProviders, setOauthProviders] = useState<OAuthPlatform[]>([]);
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState<PlatformKey | "all">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [usedSuggestionId, setUsedSuggestionId] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);

  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);

  function cycleTheme() {
    const order: Theme[] = ["system", "light", "dark"];
    setTheme(order[(order.indexOf(theme) + 1) % order.length]);
  }

  const themeIcon =
    theme === "light" ? <Sun size={18} /> : theme === "dark" ? <Moon size={18} /> : <Monitor size={18} />;

  const loadAccounts = useCallback(async () => {
    const data = await api<{ accounts: AccountView[]; oauthProviders: OAuthPlatform[] }>("/api/accounts");
    setAccounts(data.accounts);
    setOauthProviders(data.oauthProviders ?? []);
  }, []);

  const refreshConversations = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (platform !== "all") params.set("platform", platform);
    if (unreadOnly) params.set("unread", "true");
    const data = await api<{ conversations: ConversationView[] }>(`/api/conversations?${params}`);
    setConversations(data.conversations);
  }, [query, platform, unreadOnly]);

  const loadThread = useCallback(async (id: string) => {
    const data = await api<{ conversation: Thread }>(`/api/conversations/${id}`);
    setThread(data.conversation);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/accounts").then((response) => response.json()),
      fetch("/api/conversations").then((response) => response.json()),
    ])
      .then(([accountData, conversationData]) => {
        if (!active) return;
        setAccounts(accountData.accounts ?? []);
        setOauthProviders(accountData.oauthProviders ?? []);
        setConversations(conversationData.conversations ?? []);
      })
      .catch(() => {
        if (active) setToast("Could not load the inbox.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    const connected = params.get("connected");
    if (!error && !connected) return;

    window.history.replaceState({}, "", window.location.pathname);
    void Promise.resolve()
      .then(async () => {
        setShowAccounts(true);
        if (error) {
          notify(`Connection failed: ${error}`);
          return;
        }
        const name = PLATFORM_INFO[(connected ?? "") as PlatformKey]?.name ?? connected;
        notify(`${name} connected. Pulling recent messages…`);
        await fetch("/api/sync", { method: "POST" }).catch(() => null);
        await Promise.all([loadAccounts(), refreshConversations()]);
      })
      .catch(() => null);
  }, [notify, loadAccounts, refreshConversations]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshConversations().catch(() => null);
    }, 180);
    return () => clearTimeout(timer);
  }, [refreshConversations]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshConversations().catch(() => null);
      if (selectedId) void loadThread(selectedId).catch(() => null);
    }, 20_000);
    return () => clearInterval(timer);
  }, [refreshConversations, loadThread, selectedId]);

  const counts = useMemo(() => {
    const result = Object.fromEntries(PLATFORMS.map((key) => [key, 0])) as Record<PlatformKey, number>;
    for (const conversation of conversations) result[conversation.platform] += conversation.unread;
    return result;
  }, [conversations]);

  async function openConversation(id: string) {
    setSelectedId(id);
    setSuggestion(null);
    setUsedSuggestionId(null);
    setDraft("");
    try {
      await loadThread(id);
      await Promise.all([
        fetch(`/api/conversations/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ read: true }),
        }),
        refreshConversations(),
      ]);
    } catch {
      notify("Could not open this conversation.");
    }
  }

  async function send() {
    const text = draft.trim();
    if (!thread || !text || sending) return;
    setSending(true);
    try {
      await api<{ ok: boolean }>("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: thread.id,
          text,
          suggestionId: usedSuggestionId ?? undefined,
        }),
      });
      setDraft("");
      setSuggestion(null);
      setUsedSuggestionId(null);
      notify("Message sent.");
      await Promise.all([loadThread(thread.id), refreshConversations(), loadAccounts()]);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      setSending(false);
    }
  }

  async function syncAll() {
    setSyncing(true);
    try {
      const data = await api<{ ingested: number; errors: string[] }>("/api/sync", { method: "POST" });
      notify(data.errors.length ? data.errors.join("; ") : `Synced ${data.ingested} messages.`);
      await Promise.all([refreshConversations(), loadAccounts()]);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function generateSuggestion() {
    if (!thread || suggesting) return;
    setSuggesting(true);
    try {
      const data = await api<{ suggestion: Suggestion; learnedFrom: number }>("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: thread.id }),
      });
      setSuggestion(data.suggestion);
      setUsedSuggestionId(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not generate a suggestion.");
    } finally {
      setSuggesting(false);
    }
  }

  async function dismissSuggestion() {
    if (!suggestion) return;
    await fetch(`/api/suggestions/${suggestion.id}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    }).catch(() => null);
    setSuggestion(null);
    setUsedSuggestionId(null);
  }

  function useSuggestion() {
    if (!suggestion) return;
    setDraft(suggestion.text);
    setUsedSuggestionId(suggestion.id);
    composerRef.current?.focus();
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-app text-ink">
      <aside className="hidden w-[74px] shrink-0 flex-col items-center gap-2 border-r border-line bg-surface py-4 sm:flex">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 p-0.5 shadow-sm">
          <Image
            src="/logo.png"
            alt="Unified Inbox"
            width={44}
            height={44}
            className="h-full w-full object-contain"
            priority
          />
        </div>
        <button
          onClick={() => { setPlatform("all"); setUnreadOnly(false); }}
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
            platform === "all" && !unreadOnly ? "bg-active text-ink" : "text-ink-3 hover:bg-hover hover:text-ink",
          )}
          title="All conversations"
        >
          <Inbox size={19} />
        </button>
        <button
          onClick={() => setUnreadOnly((value) => !value)}
          className={cn(
            "relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
            unreadOnly ? "bg-active text-ink" : "text-ink-3 hover:bg-hover hover:text-ink",
          )}
          title="Unread only"
        >
          <span className="text-sm font-semibold">!</span>
          {Object.values(counts).reduce((sum, value) => sum + value, 0) > 0 && (
            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent" />
          )}
        </button>
        <div className="my-2 h-px w-8 bg-active" />
        {PLATFORMS.map((key) => (
          <button
            key={key}
            onClick={() => { setPlatform(key); setUnreadOnly(false); }}
            className={cn(
              "relative rounded-xl p-1 transition-colors",
              platform === key && !unreadOnly ? "bg-active" : "hover:bg-hover",
            )}
            title={PLATFORM_INFO[key].name}
          >
            <PlatformBadge platform={key} size="sm" className="h-8 w-8" />
            {counts[key] > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-ink">
                {counts[key] > 9 ? "9+" : counts[key]}
              </span>
            )}
          </button>
        ))}
        <div className="mt-auto flex flex-col items-center gap-2">
          <button
            onClick={cycleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-3 hover:bg-hover hover:text-accent-text"
            title={`Theme: ${theme} (click to change)`}
            aria-label={`Theme: ${theme}. Click to change.`}
          >
            {themeIcon}
          </button>
          <button
            onClick={() => setShowAccounts(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-ink-3 hover:bg-hover hover:text-ink"
            title="Connections"
          >
            <Settings2 size={19} />
          </button>
        </div>
      </aside>

      <section className={cn("w-full shrink-0 flex-col border-r border-line bg-surface-2 md:flex md:w-[340px]", selectedId ? "hidden" : "flex")}>
        <div className="border-b border-line px-4 pb-3 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h1 className="text-base font-semibold text-ink">Inbox</h1>
              <p className="text-[11px] text-ink-3">{conversations.length} conversations</p>
            </div>
            <button
              onClick={cycleTheme}
              className="rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-accent-text sm:hidden"
              title={`Theme: ${theme} (click to change)`}
              aria-label={`Theme: ${theme}. Click to change.`}
            >
              {themeIcon}
            </button>
            <button onClick={() => setShowAccounts(true)} className="rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-ink sm:hidden" title="Connections">
              <Settings2 size={17} />
            </button>
            <button onClick={syncAll} className="hidden rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-ink sm:block" title="Sync messages">
              {syncing ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />}
            </button>
          </div>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search all messages"
              className="w-full rounded-xl border border-line bg-field py-2.5 pl-9 pr-8 text-sm text-ink outline-none placeholder:text-ink-3 focus:border-accent/60"
            />
            {query && (
              <button onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink">
                <X size={13} />
              </button>
            )}
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => { setPlatform("all"); setUnreadOnly(false); }}
              className={cn("shrink-0 rounded-full px-3 py-1 text-[11px] font-medium", platform === "all" && !unreadOnly ? "bg-accent text-accent-ink" : "bg-hover text-ink-3 hover:text-ink")}
            >
              All
            </button>
            <button
              onClick={() => setUnreadOnly((value) => !value)}
              className={cn("shrink-0 rounded-full px-3 py-1 text-[11px] font-medium", unreadOnly ? "bg-accent text-accent-ink" : "bg-hover text-ink-3 hover:text-ink")}
            >
              Unread
            </button>
            {PLATFORMS.map((key) => (
              <button
                key={key}
                onClick={() => { setPlatform(key); setUnreadOnly(false); }}
                className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium", platform === key && !unreadOnly ? "bg-accent text-accent-ink" : "bg-hover text-ink-3 hover:text-ink")}
              >
                <PlatformBadge platform={key} size="sm" className="h-5 w-5 rounded-md" />
                {PLATFORM_INFO[key].name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Inbox size={28} className="mx-auto mb-3 text-ink-3" />
              <p className="text-sm text-ink-3">No conversations here yet.</p>
              <p className="mt-1 text-xs text-ink-3">Connect an account from Connections to receive real messages.</p>
            </div>
          ) : (
            conversations.map((conversation) => (
              <button
                key={conversation.id}
                onClick={() => openConversation(conversation.id)}
                className={cn(
                  "flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition-colors hover:bg-hover",
                  selectedId === conversation.id && "bg-active",
                )}
              >
                <PlatformBadge platform={conversation.platform} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-sm", conversation.unread ? "font-semibold text-ink" : "text-ink-2")}>{conversation.title}</span>
                    <span className="shrink-0 text-[10px] text-ink-3">{shortTime(conversation.lastMessageAt)}</span>
                  </span>
                  <span className="mt-1 flex items-center gap-2">
                    <span className={cn("truncate text-xs", conversation.unread ? "text-ink-2" : "text-ink-3")}>{conversation.lastMessage}</span>
                    {conversation.unread > 0 && (
                      <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-ink">
                        {conversation.unread}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-[10px] text-ink-3">{conversation.accountLabel}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <main className={cn("min-w-0 flex-1 flex-col bg-app", selectedId ? "flex" : "hidden md:flex")}>
        {!thread ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-line bg-surface-2 p-1.5 shadow-sm">
              <Image
                src="/logo.png"
                alt="Unified Inbox"
                width={80}
                height={80}
                className="h-full w-full object-contain"
              />
            </div>
            <h2 className="text-lg font-medium text-ink-2">Your unified inbox</h2>
            <p className="mt-2 max-w-sm text-sm text-ink-3">
              Pick a conversation to read and reply. Messages from all your connected apps land here.
            </p>
            <button onClick={() => setShowAccounts(true)} className="mt-6 rounded-lg border border-line-strong px-4 py-2 text-sm text-ink-2 hover:bg-hover">
              Manage connections
            </button>
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-line px-4 py-3">
              <button onClick={() => { setSelectedId(null); setThread(null); setSuggestion(null); setUsedSuggestionId(null); setDraft(""); }} className="rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-ink md:hidden" aria-label="Back">
                <ArrowLeft size={18} />
              </button>
              <PlatformBadge platform={thread.platform} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-semibold text-ink">{thread.title}</h2>
                <p className="text-[11px] text-ink-3">{PLATFORM_INFO[thread.platform].name} · {thread.accountLabel}</p>
              </div>
              <button
                onClick={() => void generateSuggestion()}
                disabled={suggesting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1.5 text-xs font-medium text-accent-text hover:bg-accent/20 disabled:opacity-50"
                title="Generate an AI reply suggestion"
              >
                {suggesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span className="hidden sm:inline">{suggesting ? "Thinking…" : "Suggest"}</span>
              </button>
              <button onClick={syncAll} className="rounded-lg p-2 text-ink-3 hover:bg-hover hover:text-ink" title="Sync messages">
                {syncing ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />}
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-4 py-6">
              <div className="mx-auto max-w-3xl space-y-4">
                {thread.messages.map((message, index) => {
                  const previous = thread.messages[index - 1];
                  const showDay = !previous || dayLabel(previous.createdAt) !== dayLabel(message.createdAt);
                  const isOut = message.direction === "out";
                  return (
                    <div key={message.id}>
                      {showDay && (
                        <div className="my-5 flex items-center gap-3">
                          <div className="h-px flex-1 bg-line-soft" />
                          <span className="text-[10px] font-medium uppercase tracking-wider text-ink-3">{dayLabel(message.createdAt)}</span>
                          <div className="h-px flex-1 bg-line-soft" />
                        </div>
                      )}
                      <div className={cn("flex", isOut ? "justify-end" : "justify-start")}>
                        <div
                          className={cn(
                            "max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed animate-fade-up",
                            isOut
                              ? "rounded-br-md bg-accent text-accent-ink"
                              : "rounded-bl-md border border-line bg-incoming text-ink",
                          )}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.text}</p>
                          <p className={cn("mt-1 flex items-center justify-end gap-1 text-[10px]", isOut ? "text-accent-ink/75" : "text-ink-3")}>
                            {shortTime(message.createdAt)}
                            {isOut && message.status === "sent" && <CheckCheck size={12} />}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-line px-4 py-4">
              <div className="mx-auto max-w-3xl">
                {suggestion && (
                  <div className="mb-3 rounded-xl border border-accent/30 bg-accent/[0.06] p-3 animate-fade-up">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-medium text-accent-text">
                      <Sparkles size={13} />
                      <span>AI suggestion</span>
                      {(suggestion.language || suggestion.tone) && (
                        <span className="rounded-full bg-active px-2 py-0.5 font-normal text-ink-2">
                          {[suggestion.language, suggestion.tone].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{suggestion.text}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={useSuggestion}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover"
                      >
                        Use reply
                      </button>
                      <button
                        onClick={() => void generateSuggestion()}
                        disabled={suggesting}
                        className="rounded-lg border border-line-strong px-3 py-1.5 text-xs text-ink-2 hover:bg-hover disabled:opacity-50"
                      >
                        Regenerate
                      </button>
                      <button
                        onClick={() => void dismissSuggestion()}
                        className="rounded-lg px-3 py-1.5 text-xs text-ink-3 hover:bg-hover hover:text-ink"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex items-end gap-3 rounded-2xl border border-line-strong bg-field p-2 focus-within:border-accent/50">
                  <textarea
                    ref={composerRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    rows={1}
                    placeholder={`Reply via ${PLATFORM_INFO[thread.platform].name}…`}
                    className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink outline-none placeholder:text-ink-3"
                  />
                  <button
                    onClick={() => void send()}
                    disabled={!draft.trim() || sending}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink hover:bg-accent-hover disabled:bg-active disabled:text-ink-3"
                    aria-label="Send message"
                  >
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {showAccounts && (
        <AccountDialog
          accounts={accounts}
          oauthProviders={oauthProviders}
          onClose={() => setShowAccounts(false)}
          onChanged={async () => {
            await Promise.all([loadAccounts(), refreshConversations()]);
            if (selectedId) await loadThread(selectedId).catch(() => null);
          }}
          notify={notify}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 py-3 text-xs text-ink-2 shadow-2xl animate-fade-up">
          <AlertCircle size={14} className="shrink-0 text-accent-text" />
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="ml-2 text-ink-3 hover:text-ink"><X size={13} /></button>
        </div>
      )}
    </div>
  );
}
