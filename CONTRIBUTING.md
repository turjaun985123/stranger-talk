# Contributing to StrangerTalk

Thanks for helping. A few house rules keep this project honest:

- **CI is the only judge.** GitHub Actions runs Rust fmt/clippy/tests and
  frontend typecheck/lint/build on every pull request. A change is
  verified when CI is green on the exact commit — please don't claim
  local results as proof.
- **Privacy laws are non-negotiable.** Hidden profile fields are never
  sent to the server, nothing is stored server-side, there is no
  database, and World/Bangladesh pools stay hard-partitioned. A PR that
  weakens any of these will not merge.
- **Smallest true change.** Match the existing patterns in `src/chat/`,
  `src/http/handlers/`, and `resources/js/chat/`; note unrelated rot in
  the PR description instead of fixing it inline.
- **Tests travel with behaviour.** Matching, privacy, and safety changes
  need unit or feature tests; never weaken or skip a check to go green.
- **Secrets never land in the repo.** No `.env`, no `APP_KEY`, no tokens
  in code, commits, or logs.

Open an issue first for anything larger than a bug fix, so the design
can be agreed before code is written.

## Releasing

After a release CI publish completes, push a bump commit to `main`
(`chore(release): bump deploy marker vX.Y.Z`, updating the
"Latest release" line in README's Render section; do not bump
`Cargo.toml` past the released version). Render auto-deploy watches
commits, not GitHub releases/tags — the bump commit triggers the
redeploy that downloads the new release. Watch its CI too.
