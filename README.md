# StrangerTalk

Anonymous text chat with a stranger. **No login, no register, no account.**
You may optionally save a gender and age in your own browser, choose whether
each one is shown, and filter who you want to talk to by gender and age
range. Adults only (18+).

> **Status: unverified until CI is green on the exact commit.** Wave 1
> (text chat) is written; nothing here is claimed working until GitHub
> Actions passes and a real two-browser chat is tried by a human.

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

- **Profile lives in your browser only.** Gender, age, and the two
  "show" toggles are saved in `localStorage`
  (`strangertalk:profile:v1`) only when you press *Save in this browser*,
  and *Clear saved profile* removes them immediately, any time. Filters
  are kept separately (`strangertalk:filters:v1`).
- **Hidden means never sent.** A field you chose not to show is not sent
  to the server at all — the server cannot leak what it never received.
  Only shown fields travel, ephemerally, for matching and display.
- **Nothing is stored server-side.** There is no database, no user table,
  no chat log. Sessions, rooms, and messages exist only in server memory
  and vanish on restart or disconnect. Reports are counted as a bare
  number, without chat content or profile data.
- Your partner sees shown gender/age as chips, or "Not shared".

## Matching rules

- Mutual compatibility: you match only if the stranger's **shown**
  attributes satisfy your filters **and** your shown attributes satisfy
  theirs.
- A specific filter never matches a hidden attribute. Asking for a gender,
  or an age range narrower than 18–99, only matches people who chose to
  show that detail. "Anyone" / full range matches anyone.
- Longest-waiting compatible stranger first. No self-matching.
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
- Don't share personal information with strangers. Leave or report any
  time; reporting ends the chat immediately.

## Architecture

- `src/chat/matching.rs` — pure matching/validation logic, unit-tested
  (mutual filters, hidden-vs-specific, 18/99 boundaries, inverted range,
  longest-waiting, exclusion, self-match, message bounds).
- `src/chat/store.rs` — ephemeral in-memory sessions/rooms, event fan-out,
  disconnect/timeout cleanup, per-session message rate limiting.
- `src/http/handlers/chat.rs` — guest JSON API under `/api/chat/...`.
  A session is an unguessable id plus a secret token returned once at
  join; there are no accounts or cookies identifying a person.
- `resources/js/pages/Home.tsx` — the single-page experience.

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

## Running it later

```sh
cp .env.example .env   # set APP_KEY to a generated key; never commit .env
npm ci && npm run build
cargo run --release
```

No database setup, migrations, queue worker, or Reverb server is needed.
Deploy as one process behind HTTPS. `APP_DEBUG=false` in production.

## Roadmap

1. Wave 1 (this): text chat, optional browser-only profile, gender/age
   filters, next/end/report. **Unverified until CI + human check.**
2. Later, on the owner's word: voice/video chat (WebRTC), then scaling
   state beyond one process if real usage demands it.
