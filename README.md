# StrangerTalk

Anonymous text chat with a stranger. **No login, no register, no account.**
Pick **World** or **Bangladesh** (separate pools) and tap start. Everything
else is optional and lives under **Preferences**: who you want to meet
(gender, age range), interests, and your own gender/age, which stay in the
browser unless you switch on *Show this to strangers*. Adults only (18+):
the first start button is the confirmation. English and Bangla UI, light and
dark themes (follows the device until you choose).

> **Status:** Waves 1–2 are on `main` (Wave 2 merged via PR #2, main CI
> run 51344008875 green, 47 tests passed). Wave 3 (World/Bangladesh modes
> + one-page Skip/Save → Public/Private → Random/Filter flow) lives on the
> `wave-3-modes-flow` branch and is **unverified until its own CI is
> green**; merging it to `main` is the owner's gate. A real two-browser
> chat and the design verdict remain human checks either way.

## Versions

| Piece | Pin | Evidence |
| --- | --- | --- |
| Laravel for Rust (`laravel-rust` crate) | `=0.5.0` | crates.io API checked 2026-12-23: `max_stable_version` / `newest_version` = `0.5.0` (released 2026-12-22). This is the official Laravel Rust framework (Axum + Tokio), not Laravel PHP. |
| Rust | `1.100.1` (`rust-toolchain.toml`, CI) | `static.rust-lang.org` stable channel checked 2026-12-23: `1.100.1`. |
| Frontend | React 19, Inertia v3, Tailwind v4, TypeScript 5.9, Vite Plus | Scaffold `package.json` from `laravel new --rust`. |

Scaffolded with the official Laravel CLI (`laravel new --rust`, CLI 0.5.1;
0.5.5 was announced during scaffolding). The installer's npm install ran;
its later build step was stopped — no local build, lint, or test is used for
verification in this project. GitHub Actions CI is the only judge.

## Privacy model

- **Profile lives in your browser only.** Gender, age, and the
  Public/Private choice are saved in `localStorage`
  (`strangertalk:profile:v1`) only when you press *Save* in Preferences;
  *Reset all* then *Save* removes them.
  Filters (`strangertalk:filters:v1`), interests
  (`strangertalk:interests:v1`), and settings — mode, theme, language, match alerts — (`strangertalk:settings:v1`)
  are kept separately. *Clear all my browser data* in Settings removes
  all four keys (plus the session-only 18+ confirmation) in one action.
  Wave 1/2 saved profiles migrate: public only when every saved field was
  already shown; a mixed shown/hidden profile becomes Private (the safer
  side) until the user chooses again.
- **Private (or skipped) means never sent.** Private gender/age is not
  sent to the server at all — the server cannot leak what it never
  received, your partner sees "Not shared", and a partner's specific
  gender/age filter will not match you. **Public** sends gender and age
  ephemerally for matching and display, and can satisfy the partner's
  filters. The same law covers interests: with the share toggle off (the
  default), your tags never leave the browser and matching ignores them.
- **Public age range sends only the bucket.** Under Public you may show
  exact age or a range (e.g. 25–29); range sends just that bucket, your
  exact age stays in the browser. Matching is conservative: a bucket
  only satisfies an age filter when the whole bucket lies inside it.
- **Mode is self-selected, never tracked.** World/Bangladesh is a pool
  choice stored in your browser settings and sent ephemerally with the
  join so the server can partition matching. No IP geolocation, no
  location inference, nothing persisted. Choosing Bangladesh defaults
  the UI language to Bangla only if you have never picked a language
  yourself.
- **Nothing is stored server-side.** There is no database, no user table,
  no chat log. Sessions, rooms, and messages exist only in server memory
  and vanish on restart or disconnect. Reports are counted by reason
  category only, without chat content or profile data. The live
  online/waiting counts (totals and per mode) are bare aggregates.
- **Repeat offenders are blocked for a while.** Reports from three
  different browsers within an hour stop the reported browser from
  starting new chats for 30 minutes. Each browser keeps a random id in
  local storage; the server holds only a salted hash of it, in memory.
  IP addresses are not used for blocking. Clearing all browser data in
  Settings, clearing site data, or a private window gives a new id, so
  this deters rather than prevents.
- Your partner sees shown gender/age as chips (exact age, an age range,
  or "Not shared") and only the interests you have **in common** — never
  your full tag list.

## Matching rules

- **Mode pools are hard-partitioned:** Bangladesh only matches
  Bangladesh, World only matches World — checked before everything else.
  Live counts are reported per mode (plus totals) as bare aggregates.
- **Random vs Filter:** the client sends `random` when no filter is set and
  no interests are shared, otherwise `filter`. Random means no filters of your own — the server
  empties any filters/interests the client sends, so it cannot be faked
  into a filtered search. Random never bypasses the partner's filters:
  you still only match someone whose filters your public profile
  satisfies (or who also chose Random/anyone). Filter applies your
  gender/age filters and interests preference as below.
- Mutual compatibility: you match only if the stranger's **shown**
  attributes satisfy your filters **and** your shown attributes satisfy
  theirs.
- A specific filter never matches a hidden attribute. Asking for a gender,
  or an age range narrower than 18–99, only matches people who chose to
  show that detail. "Anyone" / full range matches anyone.
- Longest-waiting compatible stranger first. No self-matching.
- **Interests are a preference, never a filter.** If both sides shared
  interests, matching prefers a compatible stranger who shares at least
  one. To avoid starving anyone, that preference holds for at most
  **15 seconds** of waiting on either side; after that, the
  longest-waiting compatible stranger wins regardless of interests.
  Gender/age filters stay hard rules throughout. While searching, the
  client polls every few seconds (which also refreshes the live counts)
  so the fallback can take effect; after ~25 seconds it offers one-tap
  relax suggestions (widen age, anyone for gender) — filters are never
  changed automatically.
- A chat survives a dropped connection for 20 seconds; the other side is
  told the stranger is reconnecting.
- A partner who already left can still be reported until your next search.
- **Next stranger** and **Report** end the chat and block re-pairing with
  that partner for the rest of your browser session. End/disconnect also
  record the exclusion.
- Age values and filter ranges are 18–99 and validated on the server;
  joining requires an explicit 18+ confirmation.

## Safety

- 18+ confirmation gate before chatting.
- No file or image uploads in v1. Messages are plain text (1–1000 chars);
  links are rendered as inert text, never as trusted clickable content.
- Rate limits on join/search/message/typing/report, small payload caps,
  server-side validation of every input.
- Don't share personal information with strangers. A client-side check
  warns once before sending anything that looks like a phone number,
  email, or social handle (you can edit or send anyway; nothing is
  logged). Leave or report any time; reporting — with a reason category:
  spam, harassment, sexual content, underage concern, or other — ends
  the chat immediately.
- Shared icebreaker prompts are curated and never ask for personal
  information; either side can request one, with a 20-second cooldown.

## Architecture

- `src/chat/matching.rs` — pure matching/validation logic, unit-tested
  (mutual filters, hidden-vs-specific, 18/99 boundaries, inverted range,
  longest-waiting, exclusion, self-match, message bounds).
- `src/chat/store.rs` — ephemeral in-memory sessions/rooms, event fan-out,
  disconnect/timeout cleanup, per-session message rate limiting.
- `src/http/handlers/chat.rs` — guest JSON API under `/api/chat/...`.
  A session is an unguessable id plus a secret token returned once at
  join; there are no accounts or cookies identifying a person.
- `resources/js/pages/Home.tsx` — the lobby; `resources/js/chat/` — chat
  screen, preferences sheet, session hook and browser storage;
  `resources/js/i18n.ts` — EN/BN UI dictionary (chat messages are never
  translated; icebreaker prompts are translated by stable prompt id so
  both sides see the same question).
- `public/manifest.webmanifest` + icons — installable PWA identity;
  OpenGraph/theme meta in `resources/views/app.html`.

### Transport: SSE + POST (and why not Reverb)

The version-matched Laravel Rust 0.5.0 docs describe two realtime paths:
broadcasting via Reverb (Pusher protocol + Echo) and first-class
server-sent events (`EventStream`). The docs state self-hosted
`reverb:start` is **local-development only** (single process, in-memory,
does not scale); production Reverb means managed Laravel Cloud. SSE has
no such caveat, fits guest ephemeral matching directly (server pushes
matched/message/typing/partner-left; client POSTs actions), needs no
extra JS client, and keeps every message visible to server-side
validation and rate limiting — unlike Reverb client "whisper" events,
which bypass the server entirely. So v1 uses SSE + POST inside the
Laravel Rust app. The session/room model is transport-agnostic, so a
future voice/video upgrade (WebRTC signaling over the same session) does
not require reworking matching.

Known v1 limits: single server process holds all state (no horizontal
scaling yet); a dropped SSE connection ends the current chat (the
session and its exclusions survive briefly for reconnect); the events
URL carries the session token as a query parameter because `EventSource`
cannot set headers — serve over HTTPS and keep access logs private.

## Release download (Linux x86_64)

The UI is embedded in the binary: one file plus `run.sh` is the whole
site. Download `stranger-talk-v0.1.1-linux-x86_64` and `run.sh` from
the GitHub release into one folder, then:

```sh
mv stranger-talk-v0.1.1-linux-x86_64 stranger-talk
chmod +x stranger-talk run.sh
./run.sh
```

(The tarball asset carries the same binary, `run.sh`, and this README.
Files in a `public/` + `resources/views/` bundle beside the binary, as
in the hosted deployment, take precedence over the embedded copies.)

Open <http://localhost:10000>. `run.sh` creates `.env` with production
defaults and a generated `APP_KEY` on first run (never printed), then
starts the binary on port **10000**. Override with `PORT=8080 ./run.sh`
(and `HOST=127.0.0.1` to bind locally only). No database, login, or
registration is needed. Verify downloads against `sha256sums.txt` in
the release.

## Running it later

```sh
cp .env.example .env   # set APP_KEY to a generated key; never commit .env
npm ci && npm run build
cargo run --release
```

No database setup, migrations, queue worker, or Reverb server is needed.
Deploy as one process behind HTTPS. `APP_DEBUG=false` in production.

## Hosting (CI-built artifact)

Hosting never uses a local build. The `Host artifact` GitHub Actions
workflow (`.github/workflows/host-artifact.yml`, on push to `main` and
manual dispatch) builds the frontend and the release binary on Rust
1.100.1 and uploads `stranger-talk-<sha>.tar.gz` (+ `.sha256`) containing
exactly what the framework deployment guide requires beside the binary:
`stranger-talk`, `public/` (including `public/build/`), `resources/views/`,
`storage/`, `.env.example`, and a `BUILD_INFO` with the commit and run id.

To host a bundle: unpack it outside the checkout, create `.env` from
`.env.example` with `APP_ENV=production`, `APP_DEBUG=false`,
`APP_URL=https://<your-domain>`, and an `APP_KEY` from
`./stranger-talk key:generate --show` (never commit `.env` or print the
key). The binary listens on `127.0.0.1:8000` by default
(`SERVER_HOST`/`SERVER_PORT` override); run it from the bundle directory
under a process manager, behind HTTPS. Current live hosting runs this
bundle on the owner's VM behind an ngrok static domain forwarding port
8000, supervised with a `recover.sh` in the host directory
(`~/workspace/stranger-talk-host/`, outside this repo) that restarts the
app and tunnel. Secrets (APP_KEY, ngrok token) live only in that host
directory, never in this repo.

## Roadmap

1. Wave 1 (on `main`, CI green run 51340754366): text chat, optional
   browser-only profile, gender/age filters, next/end/report.
2. Wave 2 (merged to `main` via PR #2, main CI green run 51344008875):
   interests matching with 15s fallback, live counts, searching timer +
   relax suggestions, icebreakers, emoji/timestamps/match alerts, age
   display exact/range/hidden, dark/light theme, EN/BN UI, clear-all
   browser data, personal-info send warning, report reasons, logo/PWA/SEO.
3. Wave 3 (merged to `main` via PR #3): World/Bangladesh mode pools,
   one-page Skip/Save → Public/Private → Random/Filter start flow,
   per-mode counts.
4. Hosting: CI-built artifact bundle behind the owner's ngrok static
   domain (see Hosting above).
5. Later, on the owner's word: voice/video chat (WebRTC), then scaling
   state beyond one process if real usage demands it.
