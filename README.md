# Aviarium

A self-hosted, installable puzzle library with Sudoku, Nonograms, 2048, Zip, Minesweeper, and Sokoban. Everyone plays the same published catalog with the same difficulty grades.

## Deploy

Copy `docker-compose.yml` and `.env.example` to your server. Name your local copy of the environment file `.env`, set the password and public URL, then run:

```sh
docker compose up -d
```

Compose runs two services. Aviarium handles its schema upgrades, puzzle jobs, and scheduled backups internally. PostgreSQL runs in its own container. Both services have health checks.

Compose pulls `ghcr.io/trustadz/aviarium:latest`, which tracks the latest public release image. The containers are named `aviarium` and `aviarium-db`. PostgreSQL and backups are stored in `./data/postgres` and `./data/backups` beside the Compose file. See [deployment](docs/deployment.md) and [Pocket ID setup](docs/deployment.md#connect-pocket-id).

## Run from the source checkout

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Configure Pocket ID in `.env`, open [http://localhost:4173](http://localhost:4173), and choose **Login with Pocket ID**.

## Develop and verify

See the [development workflow](docs/development.md) for an isolated local setup,
parallel changes, and draft PR handoff.

Node 24 and npm are required for host-side tooling.

```sh
npm ci
npm run typecheck
npm test
npm run build
```

`npm run dev` serves the frontend with the API proxied to the local Compose application. For write operations from the Vite origin, set the application's `PUBLIC_ORIGIN` to the Vite origin while developing. Use the Compose production build to test PWA installation and offline reopens. `npm run test:smoke` exercises the running production build with Chromium. See [verification](docs/testing.md).

## Publish a release

1. Open a draft PR from a feature branch. Test the local preview when applicable and wait for the automatic **Verify** and **Changelog** checks. For each user-visible change, add one new fragment under [`changelog.d/`](changelog.d/README.md); do not edit `CHANGELOG.md`. Pull requests with no user-visible change need the `changelog-not-required` label.
2. Merge all the approved PRs you want to ship together.
3. On GitHub, go to **Actions → Publish container → Run workflow**. Under **Use workflow from**, select **main**. Leave the release type on **patch** for fixes, or select **minor** for features or **major** for breaking changes. Click **Run workflow**.

The workflow reruns verification and calculates the next version from the latest stable Git tag. For example, from `v0.1.16`, patch yields `v0.1.17`, minor yields `v0.2.0`, and major yields `v1.0.0`. It sets the version in the Docker build so it appears on the About page, publishes both image tags, and creates a GitHub Release with source downloads. Release notes combine, in order, any curated `## Unreleased` content, the rendered `changelog.d/` fragments, and GitHub's generated pull-request list. Running the workflow again on the same tagged commit reuses that release number.

After publishing, open a small post-release PR and run `npm run changelog:release -- X.Y.Z`. That folds the remaining `## Unreleased` content and fragments into a dated version section, leaves `## Unreleased` empty, preserves earlier releases, and deletes the consumed fragments. Apply `changelog-not-required` to that PR because it intentionally edits `CHANGELOG.md`. Finish this before the next release so fragments are never published twice.

Use a separate PR for each change and merge all the PRs you want in the same release before running the workflow. Label PRs `enhancement` or `feature` for **Added**, and `bug` or `fix` for **Fixed**. Unlabeled PRs appear under **Other changes**. You can edit the release notes on the repository's **Releases** page.

From a terminal with the GitHub CLI, use `gh workflow run container.yml --ref main` for a patch release or add `-f bump=minor` or `-f bump=major`.

## Architecture

- `apps/web` holds the launcher, library, isolated cartridge host, IndexedDB, and PWA.
- `apps/server` holds the Fastify API, cartridge adapters, PostgreSQL migrations, OIDC, seed pool worker, and backup runner.
- `packages/game-sdk` provides renderer-neutral game, pack, attempt, leaderboard, and presentation contracts.
- `packages/cartridge-sdk` provides manifest validation, generated registration, theme generation, and dependency-boundary enforcement.
- `packages/cartridge-runtime` provides the versioned isolated runtime protocol, client, and package helpers.
- `packages/cartridge-design-system` provides shared game-facing controls and layout primitives.
- `packages/sudoku` holds the deterministic rules, versioned save contract, generator, grader, and solver.
- `packages/nonograms` holds the Nonograms rules, content and save contracts, solver, and generator.
- `packages/game-2048` holds the seeded 2048 rules and save/replay contract.
- `packages/game-zip` holds Zip's measured-tier rules, solver, generator, and seed-pool hooks.
- `packages/game-minesweeper` holds the seeded Minesweeper board generator, first-click opening, save/replay contract, and leaderboard result.
- `packages/game-sokoban` holds Sokoban's push rules, deterministic tier generator, and save replay.
- `packages/game-tap-three` is the permanent test-environment-only reference cartridge.

See [game registration and data contracts](docs/architecture.md).
