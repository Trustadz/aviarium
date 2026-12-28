# Tap Three reference cartridge

Tap Three is the permanent, test-environment-only reference game. The player
taps a button three times and the run completes. It implements only the
mandatory cartridge requirements:

- Pause/Resume, test completion and platform-controlled suspension;
- save/restore, completion reporting and active elapsed time;
- a manifest theme palette, shared controls and the shared gameplay page
  shell/header;
- structured, localized How to Play content with a `how-to-play` menu action.

It intentionally omits Reset, Share, Play Seed, hints, milestones, packs,
leaderboards, daily challenges, reader mode and interactive guide demos. It has
no legacy browser adapter, no platform game-id branch and no platform
implementation change of its own.

## Files

- `cartridge.manifest.json` — data-only discovery, capabilities, theme, artwork,
  guide, localization and the `runtime` package declaration.
- `src/contracts.ts` — level/save/quick descriptor schemas and validation.
- `src/game.ts` — the server/shared `GameDefinition` and Quick Play generator.
- `runtime/` — the self-contained browser runtime (`entry.tsx`, the gameplay
  component and runtime CSS).
- `locales/` and `art/` — game-owned English/Dutch copy and static artwork.

The manifest sets `testOnly: true`. Production hides the game from catalogs and
does not register its server definitions or routes; deployments with
`TEST_ENVIRONMENT=true` expose it. Its focused tests are
`src/game.test.ts` and the test-environment browser smoke.

Use this package as the smallest starting point for a new game. The fuller
optional patterns live in `packages/nonograms/` (worker, packs, demos, settings,
Play Seed, hints and beta content) and the other game packages.
