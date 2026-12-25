<div align="center">

<img src="public/icon.svg" alt="StrangerTalk logo" width="112" height="112">

# StrangerTalk

**Anonymous text chat with a stranger — no login, no register, no account, no database.**

[![CI](https://github.com/turjaun985123/stranger-talk/actions/workflows/ci.yml/badge.svg)](https://github.com/turjaun985123/stranger-talk/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/turjaun985123/stranger-talk)](https://github.com/turjaun985123/stranger-talk/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE.md)
[![Laravel Rust](https://img.shields.io/badge/Laravel_Rust-0.5.0-red.svg)](https://crates.io/crates/laravel-rust)
[![Rust](https://img.shields.io/badge/Rust-1.100.1-orange.svg)](rust-toolchain.toml)

[**Live**](https://strangers.turjaun.xyz) ·
[**Download v0.2.2**](https://github.com/turjaun985123/stranger-talk/releases/tag/v0.2.2) ·
[Privacy model](#privacy-model) · [Matching rules](#matching-rules) · [Safety](#safety)

</div>

Pick **World** or **Bangladesh** (separate, hard-partitioned pools) and tap
start — you are matched with a stranger for a one-to-one text chat.
Everything else is optional and lives under **Preferences**: who you want
to meet (gender, age range), shared interests, and your own gender/age,
which stay in your browser unless you switch on *Show this to strangers*.
Adults only (18+): the first start button is the confirmation. English
and Bangla UI, light and dark themes (follows your device until you
choose), installable as a PWA.

## Features

- **One-tap start** — no sign-up, no profile required; preferences are a
  sheet you can ignore entirely.
- **World / Bangladesh pools** — self-selected, hard-partitioned, never
  inferred from your IP or location.
- **Mutual matching** — gender and age-range filters, shared-interest
  preference, longest-waiting first, no self-matching, a 10 s wait before re-pairing with someone
  you ended, never with someone you reported.
- **Privacy by construction** — hidden fields are never sent to the
  server; there is no database and no chat log (see
  [Privacy model](#privacy-model)).
- **Live presence** — online/waiting counts per mode, each browser
  counted once, lobby included.
- **Chat comforts** — quote replies, typing indicator, seen receipts, not-sent marker
  with tap-to-retry, unread count in the tab title, timestamps, emoji
  insert, shared icebreaker prompts, match sound/vibration, 20-second
  reconnect grace when a connection drops.
- **Safety built in** — 18+ gate, report with reason categories,
  repeat-offender blocking (3 reports from different browsers within an
  hour blocks for 30 minutes), rate limits, inert links, a pre-send
  warning for personal information.
- **English + Bangla** UI with live language switching, dark/light
  themes, full-screen mobile chat, PWA install with an offline screen.

## Quick start (one script)

The UI is embedded in the binary, and `run.sh` downloads that binary
itself: **the script alone is the whole install**. No database, login,
or registration is needed.

```sh
curl -LO https://github.com/turjaun985123/stranger-talk/releases/download/v0.2.2/run.sh
chmod +x run.sh
./run.sh
```

Open <http://localhost:10000>. On first run `run.sh` downloads the
pinned `stranger-talk-v0.2.2-linux-x86_64` binary from the
[release](https://github.com/turjaun985123/stranger-talk/releases),
verifies it against the release `sha256sums.txt` (and refuses to run
it on a mismatch), creates `.env` with production defaults and a
generated `APP_KEY` (never printed), then hosts the site on port
**10000**. Later runs reuse the downloaded binary. Override with
`PORT=8080 ./run.sh` (and `HOST=127.0.0.1` to bind locally only, or
`VERSION=vX.Y.Z` to fetch a different release). The tarball asset
carries the same binary, `run.sh`, and this README for offline use;
with the binary already beside `run.sh`, nothing is downloaded. Files
in a `public/` + `resources/views/` bundle beside the binary, as in
the hosted deployment, take precedence over the embedded copies.

> The release binary targets **Linux x86_64** and is statically linked
> (musl), so it runs on older-glibc hosts too. For public hosting, run
> one process behind an HTTPS reverse proxy.

### Deploy on Render

Create a **Web Service** from this repo (or any repo containing only
`run.sh`) with start command `./run.sh` — no build command needed.
`run.sh` downloads the release binary itself, respects Render's `PORT`
(default 10000), and takes `APP_URL` from Render's
`RENDER_EXTERNAL_URL` so trusted-host checks pass.

**Custom domain:** after attaching the domain in Render (Settings →
Custom Domains, DNS verified), set one environment variable on the
service — `APP_URL=https://your-domain.example` — and redeploy.
`run.sh` applies `APP_URL` from the environment to `.env` on every
start, so the custom host passes trusted-host checks. Without it the
app only answers its `*.onrender.com` host and the custom domain
gets `400 Bad Request` (while `/up` still answers).
Latest release: **v0.2.1** (deploy marker — bumped after every
release, see Releasing below).

Note the free tier sleeps when idle and its filesystem is ephemeral:
each wake re-downloads the binary and mints a fresh `APP_KEY` (fine —
sessions are cookies and chat state is RAM-only).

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
- **Next stranger** and ending a chat block re-pairing with that partner
  for 10 seconds. **Report** blocks it for the rest of your session.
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

## Server limits

Up to 5,000 sessions, 3 open chats per browser, 8 messages per 5 seconds,
3 identical messages in a row and 10 skips per 30 seconds. Control and
direction-override characters are removed from messages, which are kept to
20 lines. A repeat block doubles each time (up to 24 hours, remembered for
48). `GET /api/chat/stats` returns uptime and bare totals.

## Configuration

`run.sh` writes a production `.env` on first run. The settings that
matter:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` (run.sh) | `10000` / `0.0.0.0` | Where the release binary listens |
| `SERVER_PORT` / `SERVER_HOST` | `8000` / `127.0.0.1` | Framework listen address when run directly |
| `APP_URL` | `http://localhost:10000` via run.sh | Public URL; trusted-host checks expect this host |
| `APP_KEY` | generated on first run | Session/cookie encryption key; never commit or print it |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` via run.sh | Keep debug off in production |
| `SESSION_DRIVER` / `CACHE_STORE` / `QUEUE_CONNECTION` | `cookie` / `memory` / `sync` | In-process only — there is no database to configure |

## Architecture

Built on the official **Laravel Rust** framework (`laravel-rust` 0.5.0,
Axum + Tokio — not Laravel PHP) with Rust 1.100.1, React 19, Inertia v3,
Tailwind v4, and TypeScript.

- `src/chat/matching.rs` — pure matching/validation logic, unit-tested
  (mutual filters, hidden-vs-specific, 18/99 boundaries, inverted range,
  longest-waiting, exclusion, self-match, message bounds).
- `src/chat/store.rs` — ephemeral in-memory sessions/rooms, event fan-out,
  disconnect/timeout cleanup, per-session message rate limiting, presence
  counting, report blocking.
- `src/http/handlers/chat.rs` — guest JSON API under `/api/chat/...`.
  A session is an unguessable id plus a secret token returned once at
  join; there are no accounts or cookies identifying a person.
- `src/embedded.rs` + `build.rs` — the built UI embedded in the binary
  for the single-file release; a disk bundle beside the binary wins when
  present.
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
scaling yet); the events URL carries the session token as a query
parameter because `EventSource` cannot set headers — serve over HTTPS
and keep access logs private.

## Development

Verification is **CI-only**: GitHub Actions
([`ci.yml`](.github/workflows/ci.yml)) runs Rust fmt/clippy/tests and
frontend typecheck/lint/build on every push and pull request; a green run
on the exact commit is the proof, not a local build.

```sh
cp .env.example .env   # set APP_KEY to a generated key; never commit .env
npm ci && npm run build
cargo run --release
```

No database setup, migrations, queue worker, or Reverb server is needed.
Deploy as one process behind HTTPS, with `APP_DEBUG=false` in production.
See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

### Hosting (CI-built artifact)

Hosting never uses a local build. The `Host artifact` GitHub Actions
workflow ([`host-artifact.yml`](.github/workflows/host-artifact.yml), on
push to `main` and manual dispatch) builds the frontend and the release
binary on Rust 1.100.1 and uploads `stranger-talk-<sha>.tar.gz`
(+ `.sha256`) containing the binary, `run.sh`, `public/` (including
`public/build/`), `resources/views/`, `storage/`, `.env.example`, and a
`BUILD_INFO` with the commit and run id. To host a bundle: unpack it
outside the checkout, create `.env` from `.env.example` with
`APP_ENV=production`, `APP_DEBUG=false`, `APP_URL=https://<your-domain>`,
and an `APP_KEY` from `./stranger-talk key:generate --show` (never commit
`.env` or print the key), then run it from the bundle directory under a
process manager, behind HTTPS.

### Releasing (release CI)

Releases are published by CI, never by hand. Bump `version` in
`Cargo.toml` (and the `VERSION` pin in `run.sh`), merge to `main`, then
push the matching tag:

```sh
git tag v0.1.3
git push origin v0.1.3
```

The `Release` workflow ([`release.yml`](.github/workflows/release.yml))
fails loudly if the tag does not match `Cargo.toml`, builds the
frontend, embeds it in the release binary, packages
`stranger-talk-<tag>-linux-x86_64`, `run.sh`, the tarball, and
`sha256sums.txt`, and creates the GitHub release with notes. The
shipped `run.sh` has its `VERSION` pin rewritten to its own tag, so
`./run.sh` alone always downloads exactly that release and verifies
its checksum. A manual `workflow_dispatch` run with a tag input
re-publishes an existing tag's assets.

**After every release completes, push a bump commit to `main`**
(`chore(release): bump deploy marker vX.Y.Z`, updating the
"Latest release" deploy-marker line in the Render section above —
do not bump `Cargo.toml` past the released version). Render
auto-deploy watches **commits, not GitHub releases/tags**, so the
bump commit is what makes Render redeploy and `run.sh` download the
new release. Watch that commit's CI too.

## Roadmap

- [x] Anonymous text chat: World/Bangladesh pools, mutual gender/age
  matching, interests, EN/BN UI, PWA
- [x] Safety: 18+ gate, report reasons, repeat-offender blocking,
  personal-info warning, rate limits
- [x] Single-file release: embedded UI, `run.sh` on port 10000, no
  database
- [ ] Voice/video chat (WebRTC) — text first was the owner's ruling;
  media comes later
- [ ] Scaling state beyond one process, if real usage demands it

## License

[MIT](LICENSE.md).
