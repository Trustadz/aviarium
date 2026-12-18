# Aviarium repository instructions

These instructions apply to Aviarium. Follow the user's current request when
it specifies a narrower scope or a different workflow.

## Start here

- Read the optional, untracked `AGENTS.local.md` before starting work. In a
  linked worktree, check its root first, then fall back to the primary
  checkout listed first by `git worktree list --porcelain`. Repeat this
  lookup after creating or switching to a worktree.
- Use the [development workflow](docs/development.md) for local setup, parallel
  work, and local approval before GitHub handoff. It uses the checkout, Git,
  and GitHub CLI.
- Read the [architecture](docs/architecture.md) for code entry points, shipped
  product choices, and compatibility rules. Use [verification](docs/testing.md)
  to select checks and [deployment](docs/deployment.md) for runtime operations.
- When adding a game, follow the [new-game requirements](docs/new-game-rules.md)
  and the [interactive How to play instructions](docs/interactive-game-guides.md).
- Use the target branch and the assigned work as the source of scope. Record
  lasting decisions in the relevant repository doc and change-specific decisions
  in the PR so another contributor can continue from the branch and PR.

## Cartridge architecture

- Read [the migration specification](docs/cartridge-architecture.md) and the
  provisional [cartridge contract](docs/cartridge-contract.md) before changing
  game registration, shared surfaces, manifests or the runtime host. The
  current implementation baseline is the
  [Phase 2 report](docs/cartridge-phase-2-report.md) and
  [verification](docs/cartridge-phase-2-verification.md); the historical
  [Phase 1 baseline](docs/cartridge-baseline.md) and the phase-by-phase
  deferred work record in
  [cartridge-deferred-work.md](docs/cartridge-deferred-work.md) remain the
  migration record.
- Game metadata, artwork, theme tokens, capabilities, options, menu actions,
  guide content and localization for shared surfaces come from data-only
  `packages/<game>/cartridge.manifest.json` files. The generated registry is
  `packages/cartridge-sdk/src/generated.ts`; change the manifest, then run
  `npm run cartridges:generate`. Never hand-edit the generated file.
- Keep game implementation behind the declared adapters. Shared platform
  modules and the shared SDK packages must not import a game package or another
  game. Do not add a game-id branch to generic platform infrastructure. The
  boundary list in `packages/cartridge-sdk/src/architecture-config.ts` is a
  shrinking legacy exception, not a place to add new bridges without review.
- New platform capabilities and contract extensions require explicit
  product-owner approval. Do not move files or features past the current phase;
  do not build the real runtime host, top bar or migrate players during Phase 1.
- Presentation facts are data-only, versioned, language-independent tokens.
  They never replace gameplay state, server validation or leaderboard
  eligibility. Persist them separately from game-owned save data.
- Test and production remain separately configured deployments. `TEST_ENVIRONMENT`
  is the single test authority; do not add a second flag or a parallel release
  status. Beta graduation remains a game-scoped leaderboard wipe that preserves
  unrelated saves, completions, published levels and other history.
- Run `npm run cartridges:check` with typecheck, tests and build. Phase-specific
  architecture checks and the browser suite must keep passing; do not weaken or
  bypass them. Phase 2 requires explicit product-owner approval to begin. The
  mandatory Android/iOS installed-PWA acceptance gate is a prerequisite for
  approving Phase 2 and starting Phase 3; it is not a prerequisite for beginning
  Phase 2 implementation. The owner approved Phase 2 on 2026-12-18 after the
  Android/iOS gate. The Phase 2 branch is committed locally; the push and PR are
  pending GitHub authentication. Phase 3 has not begun and must not start
  without explicit owner authorization.

## Beta games

- Beta games do not need backwards compatibility. While a game is marked
  `beta: true`, breaking changes to seeds, saves, levels, generator versions,
  or rules are allowed. Do not add compatibility shims for beta content unless
  the user explicitly asks for them.

## User-facing copy

- Do not add explanatory prose about difficulty, scoring, or other
  behind-the-scenes logic unless the user explicitly asks for that text. Keep
  Quick Play cards to controls and actions; use How to play only for requested
  instructions.
- Never add a default, idle, or unsolicited in-play textual feedback line.
  Do not add textual feedback of any kind unless the user explicitly asks for
  it. Communicate gameplay through the board, controls, animation, sound, and
  result screens instead.

## Branch, test, and review

- Use a dedicated branch under `agent/` for each distinct change. Keep
  unrelated work on its own branch or in its own checkout. Preserve existing
  working files and stage only the intended paths.
- For a user-visible change, add one new fragment under `changelog.d/`; do not
  edit `CHANGELOG.md`. Follow [the fragment contract](changelog.d/README.md) and
  run `npm run changelog:check`. Chores, tests, refactors, and the post-release
  fold PR use the `changelog-not-required` label instead.
- Before requesting local approval, run `npm run typecheck`, `npm test`, and
  `npm run build`. Run `npm run test:browser` against disposable PostgreSQL
  for changes that affect the application, migrations, or release workflow.
  Share the check results and point the user to the local diff.
- Ask for explicit approval of the local changes before pushing the branch or
  opening or updating a PR. Wait for approval. If the user asks for revisions,
  run the affected checks and request approval of the revised local changes.
- After approval, push the reviewed changes and open or update a draft PR
  against `main`. Include the verification results and reproduction steps, not
  the preview URL. GitHub checks run for both draft and ready PRs.
- Let the user test and approve before merging. A request to review or test
  does not authorize merging or publishing. A request to publish the change
  authorizes merging its passing PR and running the release workflow.

## Release

- **Verify** runs automatically on PRs and pushes to `main`. Shipping uses
  the separate, manual **Publish container** workflow on `main`, which reruns
  verification. Trigger publishing only when the user authorizes it. The
  owner can start it directly in GitHub Actions. Publishing calculates the
  next version from the latest stable Git tag using the selected patch, minor,
  or major increment and sets that version in the Docker build.
- Use `enhancement` or `feature` for PRs that add features and `bug` or `fix`
  for PRs that fix bugs so the generated release notes group them correctly.
- Release notes combine curated `## Unreleased` content, `changelog.d/`
  fragments added since the previous tag, and GitHub's generated pull-request
  list. After publishing, open the small post-release fold PR with
  `npm run changelog:release -- X.Y.Z` and apply `changelog-not-required`; do
  not leave fragments for the next release to publish again.
- After publishing, verify that the version and `latest` image tags match and
  that a GitHub Release exists for the version. See [release instructions](README.md#publish-a-release).
