# Unified Inbox

A Beeper-inspired **single inbox for Instagram, X, LinkedIn, WhatsApp and SMS**, built as a local-first Next.js app.

All messages are normalized into one conversation list and one chat UI. Each network has its own adapter under `src/lib/connectors/`, so a new network can be added without touching the UI.

## Important: what "connect an account" means here

This app uses **official APIs only**. That is deliberately different from Beeper's approach:

| | Beeper-style bridges | This app |
|---|---|---|
| Login | Your personal account credentials via Matrix bridges | Developer app tokens / OAuth |
| Personal Instagram, X, LinkedIn, WhatsApp DMs | Possible via unofficial bridges | **Not possible** with official APIs |
| Approval | Bridge-specific | Meta app review, X paid API, LinkedIn partner access |
| Reliability | Can break when a network changes | Official, supported endpoints |

Concretely:

- **Instagram** — Instagram Professional account + Meta app with `instagram_manage_messages` (Advanced Access). Inbound DMs come via webhook.
- **WhatsApp** — WhatsApp Business Cloud API. Requires a Meta business, phone number ID and system-user token. Free-form replies are limited to the 24-hour customer-service window.
- **X** — X API v2 DM endpoints with a **user-context OAuth 2.0 token** (`dm.read`, `dm.write`) on a paid plan. DMs are fetched by polling because X has no public DM webhook.
- **LinkedIn** — the Messages API is restricted to **approved partners**. The adapter makes the real API call, but will return 403 for a normal developer app.
- **SMS** — Twilio; this is the only network you can fully activate in minutes.

There is **no demo mode and no sample data**. Every account is verified against the live provider before it is saved, and every reply is sent through the real API. Empty states stay empty until you connect something.

## Run locally

Requires Node.js 20.9+ (Node 22 recommended).

```bash
cd unified-inbox
npm install
npm run db:push
npm run dev
```

Open <http://localhost:3000>, click the **settings icon** → **Connections**, then either use **Continue with Instagram/X/LinkedIn** (when OAuth credentials are configured) or paste a token and press **Verify & save**. The app calls the provider before saving; nothing is stored if verification fails. After connecting, use the refresh icon or `POST /api/sync` to pull recent messages, or wait for a webhook.

Config lives in `.env` (copy from `.env.example` if missing). Credentials you enter in the UI — and OAuth tokens — are AES-256-GCM encrypted with a key generated at `.data/master.key`. Keep that file if you want to keep reading existing credentials; delete it to invalidate them. Set `NEXT_PUBLIC_APP_URL` to the public URL (tunnel) you register with the providers, otherwise OAuth callbacks point at localhost.

Useful scripts:

```bash
npm run lint          # ESLint
npx tsc --noEmit      # type check
npm run build         # production build
npm run db:push       # sync the SQLite schema
```

## Look and feel

The app uses the supplied `Glossy Orange M Chat Logo.png` as its brand mark and favicon. A cropped copy lives at `public/logo.png`; browser icons are generated into `src/app/icon.png`, `src/app/apple-icon.png` and `src/app/favicon.ico`. The logo's orange (`#fa530b`) is the single accent color, reserved for emphasis: active filters, unread badges, the send button, focus rings and the AI suggestion actions.

Platform badges use real vector brand icons from `public/platforms/` (Instagram, X, LinkedIn, WhatsApp) instead of letter initials; SMS uses a matching message-bubble icon. They are local SVGs, so they stay sharp at any size and work offline.

Light and dark themes follow your system preference automatically via `prefers-color-scheme`. Click the theme icon in the sidebar (or in the inbox header on mobile) to cycle **System → Light → Dark**; your choice is saved in local storage. All colors come from CSS variables in `src/app/globals.css`, so changing the accent only requires editing `--accent` and its light/dark variants.

## Connecting real accounts

Start a public tunnel so the networks can reach your machine:

```bash
npx ngrok http 3000
```

The Connections screen shows the exact webhook URL for each webhook-based account.

### OAuth sign-in (Instagram, X, LinkedIn)

Add the client ID/secret pairs to `.env` to enable the **Continue with …** buttons:

```bash
META_APP_ID="..."          # Instagram
X_CLIENT_ID="..."          # X
X_CLIENT_SECRET="..."
LINKEDIN_CLIENT_ID="..."
LINKEDIN_CLIENT_SECRET="..."
```

`META_APP_SECRET` is used both as the Meta OAuth secret and for webhook signature verification. Register these redirect URIs in the corresponding developer dashboards (replace the host with your tunnel/production host):

```
http://localhost:3000/api/oauth/instagram/callback
http://localhost:3000/api/oauth/x/callback
http://localhost:3000/api/oauth/linkedin/callback
```

The OAuth flow stores a random one-time `state` record server-side (and PKCE for X), exchanges the code server-side, verifies the resulting token with the provider, then stores it encrypted. This works even when the app is opened on localhost but the callback is on a public tunnel. **Continue with Instagram** uses Instagram Login (`instagram_business_basic`, `instagram_business_manage_messages`) and works for Professional accounts without a linked Facebook Page. The alternate **Use a linked Facebook Page instead** flow requests `instagram_basic`, `instagram_manage_messages`, `pages_show_list`, `pages_manage_metadata` and `pages_read_engagement`, discovers the linked Page, and subscribes it to the `messages` webhook. You can always paste a token manually instead; it is verified the same way.

### Meta (Instagram + WhatsApp)

1. Create a Meta app and add the Instagram + WhatsApp products.
2. For **Instagram Login**, open **Instagram → API setup with Instagram login → 3. Set up Instagram business login → Business login settings**, copy the **Instagram App ID/Secret** into `META_INSTAGRAM_APP_ID` / `META_INSTAGRAM_APP_SECRET`, and register the same callback URL there. If those variables are empty, the app falls back to `META_APP_ID` / `META_APP_SECRET`.
3. Subscribe the `messages` webhook field and point it to:
   - Instagram: `https://YOUR-TUNNEL/api/webhooks/instagram`
   - WhatsApp: `https://YOUR-TUNNEL/api/webhooks/whatsapp`
4. Set `META_WEBHOOK_VERIFY_TOKEN` in `.env` to the token you chose in the Meta dashboard.
5. Set `META_APP_SECRET` in `.env` to enable `X-Hub-Signature-256` verification.
6. In the app, use **Continue with Instagram** for a Professional account. The app subscribes the webhook automatically. Use **Use a linked Facebook Page instead** only if the Instagram account is linked to a Page and you have `MODERATE` access to it. WhatsApp requires the phone number ID, which is verified with a live Graph API request.

### X

1. Create an X developer app, enable user-context OAuth 2.0 with `dm.read`, `dm.write`, `tweet.read`, `users.read`.
2. Use **Continue with X** (if `X_CLIENT_ID` / `X_CLIENT_SECRET` are set) or paste a user access token. The token is checked with `/2/users/me` and your user ID is detected automatically.
3. Click the refresh icon or `POST /api/sync` to pull recent DM events. Add this to a cron if you want continuous polling.

### LinkedIn

Use **Continue with LinkedIn** (if configured) or paste an access token issued to an app that has been granted Messages API access. Without partner approval the adapter will return a 403, which is surfaced in the account's status.

### SMS (Twilio)

1. Buy a Twilio number.
2. Set its **A message comes in** webhook to `https://YOUR-TUNNEL/api/webhooks/sms` (HTTP POST).
3. Add the Account SID, Auth Token and E.164 phone number in the SMS account form.
4. Optionally set `TWILIO_VERIFY_SIGNATURE=true` to validate `X-Twilio-Signature`.

## AI reply assistant

Open any conversation and click **Suggest** in the chat header. The assistant reads the recent thread plus your own past replies on that account, then drafts a reply in the same language and tone. You can **Use reply**, **Regenerate**, or **Dismiss**.

It learns from what you actually send:

- Sending a suggestion unchanged marks it `used` and adds it to your style examples.
- Editing a suggestion before sending marks it `edited` and stores your edited version, which gets priority next time.
- Dismissing marks it `dismissed` so it isn't reused.
- Style profiles are kept per conversation and per account, so your WhatsApp voice and your LinkedIn voice stay separate.

Configure any OpenAI-compatible chat-completions API in `.env`:

```bash
AI_BASE_URL="https://api.openai.com/v1"   # or OpenRouter / Groq / local Ollama
AI_API_KEY="sk-..."
AI_MODEL="gpt-4o-mini"
```

For a free local model, install [Ollama](https://ollama.com), run `ollama pull llama3.2`, then set `AI_BASE_URL="http://localhost:11434/v1"`, `AI_MODEL="llama3.2"` and `AI_API_KEY="ollama"`. Restart the app after changing `.env`.

Without `AI_API_KEY`, the Suggest button will show a configuration message instead of calling a model. Message text is sent to whichever provider you configure — use a local model if that matters.

## How it fits together

```
src/app/                     Next.js App Router pages + API route handlers
  api/accounts/              create/list/delete verified connected accounts
  api/oauth/[platform]/      OAuth start + callback (state/PKCE, encrypted tokens)
  api/conversations/         searchable, filterable unified conversation list
  api/conversations/[id]/    thread messages, mark as read
  api/messages/              send a reply through the right connector
  api/suggestions/           generate an AI reply from thread + learned style
  api/suggestions/[id]/      feedback on a suggestion (dismiss)
  api/webhooks/[platform]/   inbound Meta / Twilio webhooks (with verification)
  api/sync/                  polling for X DMs and recent Twilio SMS (webhooks handle the rest)
src/lib/connectors/          one adapter per network (send + inbound parsing)
src/lib/ai.ts                OpenAI-compatible reply generation
src/lib/validation.ts        live credential verification before anything is saved
src/lib/oauth.ts             server-side OAuth config, code exchange, callbacks
src/lib/learning.ts          style profiles + suggestion feedback
src/lib/ingest.ts            webhook/poll → conversation + message persistence
src/lib/crypto.ts            credential encryption and signature checks
prisma/schema.prisma         Account / Conversation / Message schema (SQLite)
```

## Scope and limitations

- Single-user local app: no login, no multi-tenant isolation, no roles.
- Text messages only — no images, attachments, reactions or read receipts.
- No real-time delivery for X/LinkedIn; they are polled on demand (and the UI refreshes every 20 seconds).
- WhatsApp template messages for outside the 24-hour window are not implemented.
- X encrypted "Chat" messages are not exposed by the API.
- LinkedIn inbound messages need a partner webhook, which is not wired up here.
- SQLite is intentional for zero-setup local use; swap in Postgres for production.
- This is not affiliated with Beeper or any of the networks.

## A note on the Beeper repos next door

The `repos/` folder alongside this app contains Beeper/Matrix bridge projects (iMessage, WhatsApp, Instagram, etc.). This app does **not** import or run them; it is a clean-room implementation using each network's official API. See the project survey notes in the conversation for a breakdown of those repos.
