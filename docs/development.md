# Aviarium development workflow

This workflow assumes a local checkout, Git, and permission to push a feature
branch and open a draft pull request on GitHub. Node 24 and npm run the project.
The full browser suite also needs Chromium and disposable PostgreSQL 15.
Docker is one way to supply PostgreSQL. A local test session needs no Pocket
ID account.

## Pick up a change

1. Read [AGENTS.md](../AGENTS.md), any local instructions it points to, the
   request, and the relevant parts of the [architecture](architecture.md) and
   [verification guide](testing.md). If
   the task names an issue or PR, read its description and discussion with
   `gh issue view NUMBER --comments` or `gh pr view NUMBER --comments`.
2. Inspect `git status --short --branch`, `git worktree list`, and the open
   PRs with `gh pr list --state open`. Compare likely changes to shared routes,
   contracts, migrations, and browser fixtures. Coordinate the order in the
   affected PRs when changes depend on each other. Use a single contributor
   per branch at a time and verify overlapping work against the resulting
   `main` when the dependency lands.
3. For a new change, start a dedicated `agent/` branch from the current
   `origin/main`. A linked worktree keeps existing work and local files in
   place. Pick a unique branch and directory and run from the new worktree.
   For a continuation, use the existing PR branch after checking that its
   checkout is available and identifying any work already in progress.

   ```sh
   git fetch origin main
   git worktree add -b agent/short-description ../aviarium-short-description origin/main
   cd ../aviarium-short-description
   npm ci
   ```

4. Re-read the repository and optional local instructions from the new
   worktree before editing. The primary checkout's local instructions are
   available by following the lookup in [AGENTS.md](../AGENTS.md).
5. Trace the change through its normal entry points. Preserve existing
   behavior outside the requested scope. Include any affected user-visible
   strings in both locale catalogs and check existing data when changing
   saved state or published content. Document durable decisions with their
   rationale and compatibility implications in the nearest relevant doc.

Check `git log -- <path>` for the history behind a choice. Capture any necessary
product clarification in the task or PR so it travels with the work. Compare
`git diff origin/main...HEAD` and the PR discussion before taking over a branch.

## Record a changelog fragment

Every pull request that changes user-visible behavior adds one new file under
`changelog.d/`. Do not edit `CHANGELOG.md`; the separate **Changelog** workflow
rejects shared changelog edits. A fragment is named
`<slug>.<category>.md`, preferably with the PR or issue number as the slug and
one of the categories `added`, `changed`, `fixed`, `improved`, `security`, or
`upgrade`. Use a unique filename so parallel pull requests never edit the same
file. Follow the body rules in [changelog.d/README.md](../changelog.d/README.md)
and validate with `npm run changelog:check`.

Pull requests with no user-visible change (chores, tests, refactors, and the
post-release fold PR) apply the `changelog-not-required` label instead. The
release flow renders the fragments added since the previous tag into the
release notes and folds them into `CHANGELOG.md` with
`npm run changelog:release -- X.Y.Z`.

## Run an isolated preview

For a requested preview, start with a database dedicated to the change. This
example starts PostgreSQL in a disposable container with a Docker-assigned
loopback port. Choose a unique container name and wait for the readiness
command to report that PostgreSQL is accepting connections.

```sh
export AVIARIUM_DEV_DB=aviarium-db-short-description
docker run --rm -d --name "$AVIARIUM_DEV_DB" \
  -e POSTGRES_PASSWORD=aviarium-local-test \
  -p 127.0.0.1::5432 postgres:15-bookworm
docker exec "$AVIARIUM_DEV_DB" pg_isready -h 127.0.0.1 -U postgres
export AVIARIUM_DEV_DB_URL="postgresql://postgres:aviarium-local-test@$(docker port "$AVIARIUM_DEV_DB" 5432/tcp)/postgres"
```

Build and run the same Fastify entry point used by the app container. Choose a
free port and set `PUBLIC_ORIGIN` to the URL reviewers will open. The combined
browser suite reserves port 4183. Follow the [deployment guide's test-mode
settings](deployment.md#test-without-pocket-id) and any applicable local
instructions for the preview.

Check `/health/ready` at the configured origin to verify startup. Open
the preview URL and use **Account menu → Device settings → Test user
role** for User and Admin flows. Use the built app to test
service worker installation, upgrades, and offline play. Each browser origin
has its own cookies, IndexedDB, and service worker, so give parallel previews
different ports. For backup changes, install the PostgreSQL client tools and
keep the backup directory outside the staged diff.

The root Compose files are the deployment and source-build defaults. They
use fixed container names, so a distinct Compose project name alone cannot
isolate concurrent previews. The host-side commands above avoid those
collisions. See [deployment](deployment.md#test-without-pocket-id) for the
equivalent application modes. Keep a requested preview running for handoff.
When done with this disposable environment, stop its app process and run
`docker stop "$AVIARIUM_DEV_DB"`.

## Verify and request local approval

Run `npm run typecheck`, `npm test`, and `npm run build` before requesting
local approval. `npm test` includes the changelog compiler and CI diff-rule
tests; also run `npm run changelog:check` when the change adds or edits
fragments. For application, migration, or release workflow changes,
also run the combined browser suite. Install Chromium with `npx playwright install chromium`
or set `AVIARIUM_CHROMIUM` to a compatible installed executable. See
[verification](testing.md) for narrower runs and manual device checks.

```sh
AVIARIUM_BROWSER_TEST_DATABASE_URL="$AVIARIUM_DEV_DB_URL" npm run test:browser
```

The combined runner creates and drops its own databases on that PostgreSQL
server. Its smoke app uses fixed port 4183, so run one combined suite at a time
per host and leave that port free. The OIDC and localization apps default to
4192 and 4194. Set `AVIARIUM_OIDC_TEST_PORT` and
`AVIARIUM_I18N_TEST_PORT` to free ports if those defaults are occupied. For
documentation-only work, also check changed internal links and examples
against the checkout.

Inspect `git status` and the full local diff. Share the check results, the
local diff, and the manual scenarios the user can review. If the user requested
a preview, include its URL.

Ask the user to approve the local changes for GitHub. Wait for an explicit
approval before pushing or opening or updating a PR. If the user asks for
changes, verify the revised version and request approval again.

## Beta graduation

Graduating a game from beta to stable is a release operation, not a contract
change:

1. Remove `beta` from the game's manifest and its `GameDefinition.meta`.
2. Raise the manifest `runtime.packageVersion` above every beta package version.
   This makes cached beta cartridges older than the stable release.
3. Add a new SQL migration that calls
   `SELECT graduate_game_to_stable('<game-id>', <stable-package-version>);`.
   This explicit operator/migration call is the only graduation trigger; no
   application code or admin toggle invokes it. The function deletes every
   save, completion, Challenge attempt, leaderboard row (including Challenge
   standings and moderation rows that cascade from them) and sync receipt for
   that game, and records the stable release boundary. Published levels, seed
   plays and other non-progress history are kept. A connected client that sees
   the retired-cartridge response also clears its cached previous-best values
   for that game.
4. Run the cartridge checks, tests and the leaderboard smoke. A save's origin
   cartridge version is captured from the running package on its first
   checkpoint and is never overwritten when a newer package resumes it. The
   release guard rejects progress and results from an older cartridge version or
   a beta-era completion even when they synchronize after graduation; the client
   drops the retired local sessions and completions for that game.

The service-worker/package update path remains unchanged: compatible cached
cartridges may still launch for history, while stable leaderboards accept only
results from the stable release or later.

## Publish an approved draft

After approval, stage explicit paths, commit the reviewed change, and push the
named feature branch. Create a draft PR against `main` or update the existing
draft. For example, after confirming GitHub CLI authentication:

```sh
git push -u origin agent/short-description
gh pr create --draft --base main --head agent/short-description \
  --title "Describe the change" --body-file /tmp/aviarium-pr-body.md
```

Record the approved local handoff in the draft PR. Include the requested
behavior and why it changed, relevant design choices, the current commit, check
commands and outcomes, and remaining manual scenarios with expected results. Do
not put a preview URL in the pull request body or comments. A loopback or LAN
address is reachable only from the review host, and the preview is usually
stopped by the time the pull request exists, so it is dead information for a
reviewer. Record how to reproduce the preview instead: the branch or commit,
build and run commands, test-mode settings, and seed data. Link the issue if
there is one. Use `enhancement` or `feature` for features and `bug` or `fix`
for fixes. State the fragment filename, or why the pull request has the
`changelog-not-required` label.

After publishing, apply any local cleanup instructions. Read the PR thread and
check results with `gh pr view NUMBER --comments` and
`gh pr checks NUMBER`. GitHub runs **Verify** and **Changelog** on drafts and
ready PRs. Address feedback on the same branch, rerun affected checks, and
obtain local approval before pushing the revised commit and updating the PR.
Report environment or authentication blockers with what was verified locally.
Merge and production publishing require owner authorization. For an authorized
release, use the [release workflow](../README.md#publish-a-release).
