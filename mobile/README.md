# ReConnect AI — Mobile App

Native iOS/Android app built with [Expo](https://expo.dev) (SDK 58) + React Native + TypeScript +
Expo Router. It talks to the **same** Supabase project and FastAPI backend as the web app, so
accounts, memories, connections, and messages stay in sync across web and mobile.

## Feature parity with web

| Web route | Mobile screen | Notes |
|---|---|---|
| `/` Landing | Entry (signed out) | Same story; Detective teaser included |
| `/login`, `/signup`, `/reset-password` | `(auth)` group | Same password policy, resend cooldown, friendly errors |
| `/onboarding` | `(auth)/onboarding` | Same 3 steps: hometown, school, discovery |
| `/app` Feed | Home tab | Composer + photo, stories tray, likes/saves/comments, trending tags, suggested people |
| `/app/detective` | Detective tab | Public; text/photo analysis, clue review, matches, community results, Memory Rescue, save-as-memory |
| `/app/discover` | Discover tab | Searchable opt-in directory, connect/block/report |
| `/app/memories` | Memories tab | Create/edit/delete/share, photo attach + viewer |
| `/app/connections` | More → Connections | Incoming/outgoing/connected/declined, accept/decline/cancel, report/block, message |
| `/app/communities` (+ details) | More → Communities | Browse/create/join/leave, members, member memories |
| `/app/messages` | Messages tab | Direct + group chats, realtime, reactions, read receipts, attachments, search, scam pre-check, group management |
| `/app/notifications` | More → Notifications | Live inbox, unread filter, deep links |
| `/app/profile` | More → Profile | Edit profile, avatar/cover photos, schools, places, your memories |
| `/app/settings` | More → Settings | Appearance, discovery, blocks, scam self-check, your reports, Shield status, password, sign out |
| `/app/moderation` | More → Moderation | Moderator-only queue with status workflow |

The data layer (`src/lib/db|messages|notifications|communities|stories|trending|suggested|paging|shield.ts`)
is shared logic with `frontend/src/lib` — same tables, RPCs, RLS expectations, and realtime channels.
Only the platform adapters differ (`supabase.ts`, `api.ts`, `storage.ts`, `photo.ts`, auth redirects).

## Prerequisites

- Node 20+ and npm
- Expo Go on your phone (quickest), or an iOS simulator / Android emulator
- The repo's Supabase project credentials (same values as `frontend/.env.local`)

## Setup

```bash
cd mobile
cp .env.example .env
# Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
# EXPO_PUBLIC_API_URL is optional — it defaults to the deployed backend.
# For a local backend use your LAN IP, e.g. http://192.168.1.20:8001
# (a device/simulator's localhost is not your laptop).
npm install
```

## Run

```bash
npm start          # dev server + QR for Expo Go
npm run ios        # iOS simulator
npm run android    # Android emulator
```

Then sign in with your ReConnect account (or create one in-app).

## Verify

```bash
npm run typecheck   # tsc --noEmit
npx expo-doctor     # 20/20 project health checks
npx expo export -p ios   # production bundle smoke test
```

## Project layout

```
mobile/
  app/
    _layout.tsx            Root stack + providers (theme, auth, toast)
    index.tsx              Entry: splash → app when signed in, landing otherwise
    (auth)/                login, signup, reset-password, onboarding
    (app)/                 tab bar (Home, Discover, Detective, Memories,
                           Messages, More) + hub screens
  src/
    lib/                   Backend clients (Supabase + FastAPI detective/shield)
    context/               Auth, theme, toast, moderator/unread hooks
    components/            ui kit, PostCard, ReportDialog
  app.json                 Expo config (scheme: reconnect://)
```

## Native differences from web

- **Sessions** persist in SecureStore (iOS Keychain / Android Keystore); the reset-password email links back to the web app.
- **Photos** come from the camera roll or camera (`expo-image-picker`) and upload as
  byte arrays to the same private Supabase buckets. HEIC and oversized shots are
  transcoded to JPEG first, since the backend only accepts JPEG/PNG/WebP/GIF.
- **Detective photo analysis** posts multipart form data from the device file URI.
- **Realtime** (messages, notifications, stories, likes) works over the same Supabase
  channels as web.
- **Push notifications** are not wired yet — the in-app inbox is live, but there is no
  Expo push integration. That is the one deliberate gap vs. web's bell; see below.

## Push notifications (opt-in)

The app supports push for messages + activity, but only when the user flips
the switch in Settings → Push notifications. Nothing registers — and iOS never
prompts — until then. Tapping a push deep-links to the right screen.

**Important: Expo Go cannot receive remote pushes.** To get them on your
phone you need a development build (`npx expo run:ios`, needs Xcode) or an
EAS build. The toggle explains this in-app when tapped from Expo Go.

One-time server setup (do these in order):

1. **Apply the tables** — run `supabase/migrations/0024_push_notifications.sql`
   in the Supabase dashboard SQL editor (or `supabase db push`).
2. **Deploy the function:**
   ```bash
   supabase functions deploy send-push
   ```
   (needs the Supabase CLI linked to the project; no secrets required).
3. **Create two Database Webhooks** (Dashboard → Database → Webhooks → New):
   - `messages` table, INSERT events → `POST https://<project>.supabase.co/functions/v1/send-push`
   - `notifications` table, INSERT events → same URL
   - Headers: `Authorization: Bearer <anon key>`
4. **(Optional) shared secret** — set `PUSH_WEBHOOK_SECRET` on the function
   (`supabase secrets set PUSH_WEBHOOK_SECRET=…`) and add the same value as an
   `x-webhook-secret` header on both webhooks.
5. **Link EAS** — `npx eas init` inside `mobile/` writes the project id into
   `app.json`; the client needs it to mint push tokens. (Android production
   builds additionally need a Firebase `google-services.json`.)

How it works: each webhook POSTs the new row to `send-push`, which looks up
the recipient's prefs + device tokens and fans out via the Expo Push API.
`new_message` notification rows are skipped server-side because the messages
webhook already covers them (no double alerts). Dead tokens are pruned
automatically from Expo's error tickets.

## Suggested next steps

1. Badge counts (server-computed unread totals per push).

Builds run through EAS (`eas.json`): `development` for day-to-day device
testing, `preview` for internal test builds, `production` (auto-incrementing
build numbers) for TestFlight / Play tracks. First link the project once with
`npx eas-cli@latest init`, then e.g. `eas build --profile preview`.

App icons/splash are generated from `../assets/reconnect-ai.png` (repo root)
via `npm run icons` (`scripts/generate-icons.js`); re-run it after any rebrand.
