# Cartridge migration deferred work

Status: tracking record for requirements intentionally deferred beyond Phase 1,
updated with the Phase 2 implementation and the Phase 3 implementation. Phase 3
is complete on its local branch and awaits product-owner review; Phase 4 must
not start without explicit approval. The authoritative source remains
[the migration specification](cartridge-architecture.md). This file records
where each deferred architectural requirement is completed; it does not add,
remove or reinterpret a requirement. Phase 2 was approved by the product owner
on 2026-12-18 after the mandatory Android/iOS installed-PWA gate and merged
into `main`. Phase 3 was authorized; its implementation is described below and
has not been pushed or opened for review.

The preserved specification body is unchanged except that section 3.20 was
strengthened by product-owner direction in Phase 3 to record the permanent
contract-governance rules; the top provenance note records this. The Phase 0
report is byte-identical to the supplied evidence. No deferred requirement was
removed.

Phase 1 completed the baseline, data-only manifests, generated registration,
game-owned locale resources, guide/demo references, theme declarations,
presentation-fact schema for saves/completions, dependency enforcement and
temporary adapter boundaries. Phase 2 implements the shared isolated runtime
mechanism and the Sokoban gameplay-shell proof; the remaining obligations are the
real-device acceptance gate, the proof game's non-gameplay legacy surfaces and
the later game/cleanup phases.

## Phase 2 — Isolated runtime host and gameplay-shell proof (implemented)

Phase 2 owns the shared platform mechanism and the proof game. It is responsible
for:

- the platform-supplied opaque runtime host and its typed, versioned protocol:
  initialization, mode/capability negotiation, state restore, checkpoints,
  completion, milestones, pause/resume/suspension, reset and new-game requests,
  settings, review/seed-review/demo modes, control availability, share payloads,
  resource delivery, errors and shutdown;
- authorization checks for runtime identity, mode, attempt identity, channel
  ownership and stale/invalid/duplicate messages;
- mode restrictions: demo and seed-review cannot create attempts, saves,
  completions, leaderboard entries or Challenge claims; game-specific
  computation runs only in a visible game-content surface, never in a hidden
  runtime;
- shared surfaces render manifest data without starting or executing game
  components; replace the remaining `game.preview` rendering on History (and any
  Library Hero fallback) with static manifest artwork and do not add a dynamic
  thumbnail or preview-generation subsystem;
- self-contained cartridge packaging: main module, worker, CSS and all declared
  resources delivered through the approved resource mechanism, with no
  same-origin runtime script/worker dependency;
- package verification before activation, safe activation of cached resources,
  preservation of a working package during interrupted updates, and no
  activation of an incompatible or unsafe package; use the existing asset-update
  architecture for genuine runtime incompatibility, do not force a game download
  solely for shared component styling, and keep older compatible packages
  playable without a new design-system version framework;
- integration with Aviarium's actual production build and service worker for
  shell and package caching; the platform service worker must not be required to
  control the opaque runtime;
- CSP and script-initiated network restrictions, resource access limited to the
  current verified package, preservation of server authentication/authorization,
  SameSite cookies, CSRF and normal API protections, and the documented
  self-navigation limitation;
- the platform top bar and fixed control set, including order, availability,
  theme colours, completion/review/pause states, test-only Auto Solve, removal of
  Leaderboard navigation, unreachable Settings and unused Finish, keyboard/touch
  and screen-reader behavior;
- platform-owned Pause/Resume presentation, automatic visibility/background
  pause, dialog/overlay suspension and hiding gameplay information from view and
  assistive technology;
- Reset confirmation and same-attempt reset semantics owned by the platform;
- test completion in test environments, production non-exposure, and the
  offline test-environment identity and queue-origin association required by
  section 3.13;
- platform-owned Share and share-sheet integration through the contract;
- the shared design-system package, bundled into the runtime, including
  conventional controls, theme tokens, platform labels, reader mode and
  reduced-motion behavior;
- keyboard shortcut forwarding for platform controls;
- **level and pack presentation facts:** Phase 1 persists presentation facts on
  saves and completions only. Phase 2 owns the generic schema/storage/fallback
  extension for individual level and pack records and their rendering on shared
  surfaces; each game phase supplies its own level/pack facts. This closes the
  Phase 1 deferral identified in section 3.7;
- the deliberately misbehaving runtime and isolation/network negative tests,
  including the documented browser self-navigation limitation;
- the mandatory Android and iOS installed-PWA acceptance gate (owner-confirmed),
  BOOX deferred by the owner for now, and baseline startup, memory and
  package-size measurements using the production build and service worker;
- proof that the platform can add a compliant game without generic platform
  changes, the platform cannot read game document internals, game CSS/JS does
  not enter platform documents, inactive runtimes are destroyed, suspended
  runtimes cannot progress hidden, messages cannot cross runtimes, and cached
  launch works offline;
- removal of the legacy compact seed-share game-id branch in `main.tsx` when the
  platform player shell replaces it.

The implementation obligations above are complete in the Phase 2 branch. The
measurements in the final bullet were recorded in
[the Phase 2 verification record](cartridge-phase-2-verification.md). The owner
has confirmed the Android and iOS installed-PWA gate; BOOX is deferred by the
owner for now. The owner approved Phase 2 on 2026-12-18. Phase 2 was merged
into `main` through PR #106.

## Phase 3 — Sokoban migration (implemented; awaiting owner review)

The Phase 3 implementation on branch `agent/cartridge-phase3` completes
Sokoban's migration. The product owner approved the prepared-level handoff and
runtime contract/protocol v2 change before implementation, with the amendment
that internal level preparation is independent of Play Seed and Share. The
implementation follows that approval:

- Sokoban's Quick Play menu/form, seed review and headless preparation, guide
  demos, menu, result standings and leaderboard annotations run through the platform's
  generic surfaces and the isolated runtime. The remaining browser-only
  Sokoban modules and their architecture exceptions are removed; the server
  adapter is the only platform import of the Sokoban game package.
- `prepared` is accepted only from `seed-review`; `seedInput` carries a shared
  seed code or a raw seed with generator version and game options. Existing
  approved level data is passed through without unnecessary regeneration. The
  mechanism is not tied to Play Seed or Share.
- The server derives quick-play descriptors from runtime-generated levels,
  resolves board keys through `/api/games/:game/leaderboard-key`, and retains
  presentation facts on leaderboard results for generic annotations.
- Runtime game metadata and platform theme CSS are generated at build time from
  the existing game definition and manifest, so the browser does not import a
  game definition for Sokoban. Vite development serves the same verified
  package shape through Cache Storage.

The evidence is in [the Phase 3 report](cartridge-phase-3-report.md) and
[verification record](cartridge-phase-3-verification.md). Automated checks pass;
the owner's manual preview and play-testing review is pending. No Phase 4 work
has started and no push or PR has been created.

Remaining transitional items after Phase 3:

- The other five games' non-gameplay surfaces remain on their legacy browser
  adapters until their phases: Quick Play menu/forms and browser-side level
  generation, Play Seed/seed review, guide demo components, legacy player
  chunks and labels, leaderboard board-key/tag computation and mutation extras.
  No new exception was added.
- The legacy compact seed-share game-id branch in `main.tsx` remains only for
  the other legacy players (Minesweeper and Zip); the migrated gameplay shell
  uses the platform share sheet and does not use it. It is scheduled for the
  final legacy cleanup.
- BOOX expectations and per-device performance remain outstanding; the Android
  and iOS installed-PWA gate and cache persistence across full termination were
  owner-confirmed for Phase 2.
- Phases 4–8 migrate the remaining games; phase 9 completes cleanup and final
  enforcement.

## Phases 4–8 — remaining game migrations

Each game phase migrates its game completely, removes its legacy browser
presentation, verifies its gameplay and shared surfaces, supplies its
presentation facts and checks, and stops for a play-testing checklist and
approval. In addition to the per-game items in the specification:

| Phase | Game | Deferred requirements completed |
| --- | --- | --- |
| 4 | Sudoku | Migrate; workers and online/offline generation; packs and historical saves; seed sharing/review; guide demos; localization/reader/accessibility; results/leaderboards/Challenges/offline; Pause/Resume; test completion; Reset; Share; keyboard forwarding; shared strategic hint presentation and pause-aware hint cooldown; level/pack presentation facts; verify Sokoban compatibility; remove Sudoku's legacy browser files |
| 5 | Nonograms | Migrate; Pause/Resume; test completion; Reset; Share; shared strategic hint presentation; packs; guide demos; localization; result/leaderboard/Challenge/offline/teardown; level/pack presentation facts; remove Nonograms' legacy browser files |
| 6 | 2048 | Migrate; Pause/Resume (new); test completion (new); no Reset/Share/Play Seed/Hints; score and time boards; milestone flow; internal deterministic generation and seeds; historical saves; guide accuracy and removal of seed-sharing references (the Phase 1 manifest still preserves the legacy guide text until this phase); remove all user-facing seed-code surfaces and exact-board replay; preserve seed data/Challenges/validation/tests; remove 2048's legacy browser files |
| 7 | Zip | Migrate; Pause/Resume; test completion including actual completion; Reset; Share; next-step hint and pause-aware cooldown; pointer/drag; leaderboards/Challenges/offline/teardown; remove Zip's legacy browser files; remove the Zip-specific cache-floor branch from the shared seed pool |
| 8 | Minesweeper | Migrate; Pause/Resume; test completion; Share; remove Reset without a replacement; leaderboards/Challenges/offline/teardown; remove Minesweeper's legacy browser files |

The explicit legacy browser files for each game are listed in
`packages/cartridge-sdk/src/architecture-config.ts` and frozen by
`packages/cartridge-sdk/src/repository.test.ts`. Their target phases are the
game phases above; removing a file from a list is expected and requires updating
the frozen snapshot. Adding an exception requires product-owner approval.

## Phase 9 — cleanup and final enforcement

Phase 9 completes the remaining platform/enforcement work:

- remove legacy browser adapters and the executable presentation registry;
- remove per-game top bars and redundant controls, obsolete platform
  attempt-deleting Reset behavior, unreachable Settings and unused Finish
  controls, duplicate HintDrawer/NonogramHintDrawer implementations, old
  game-specific pause panels and navigation controls, obsolete 2048 seed-sharing
  UI/Play Seed route/seed chips/guide text, and platform game CSS or other
  obsolete integration;
- remove every temporary migration exception, including the frozen legacy game
  UI/adapters and the remaining game-id branches (marketing/pack-cover branch in
  `LibraryHero.tsx`, compact share branch in `main.tsx` if not removed in Phase
  2, and the Zip cache-floor branch in `seed-pool.ts` if not removed in Phase 7);
- finalize top-bar, pause, reset, test-environment, shared-design-system, hint
  and localization enforcement and verify all six games use the common
  architecture;
- ensure conventional shared components are used where applicable, with no
  game-specific copies or forks; ensure the shared strategic hint package
  contains presentation but no game-specific solving algorithms or content; and
  ensure shared packages cannot import platform internals or game code;
- final visual, component, integration and conformance checks for shared
  controls and states (browser isolation alone is not claimed to prove visual
  consistency) and final accessibility verification;
- implement and verify the beta-graduation rule: a game-scoped leaderboard wipe
  including Challenge standings, with guards so beta-era results cannot enter
  stable leaderboards after the wipe even when synchronized later or generated by
  an older installed beta cartridge, while preserving unrelated saves,
  completions, published levels and other history;
- verify stable-game save/generator/ruleset/leaderboard compatibility across all
  six games, plus final accessibility, responsive, reduced-motion and visual
  conformance checks;
- update agent instructions, architecture docs, game contract, new-game rules,
  design docs and the final baseline contract, and finalize the provisional
  contract after the isolation mechanism and all six games are verified;
- finalize game-owned localization resources and shared-surface vocabulary for
  offline language switching and the documented fallback chain, without
  duplicating platform-owned strings;
- verify there is no second browser execution architecture and that adding a
  compliant game still needs no generic platform implementation change;
- run final verification and report.

## Contract governance

Contract changes follow
[the cartridge contract governance](cartridge-contract.md#contract-governance).
The Phase 2 baseline is accepted, so every addition, removal or semantic change
requires explicit product-owner approval before implementation, including
optional and backwards-compatible extensions. Approval of a migration or a new
game does not authorize a contract change. No phase may silently expand, bypass
or circumvent the contract or add game-specific exceptions to generic platform
infrastructure.

## Deliberately completed in Phase 1 (not deferred)

- data-only manifests, generated registration and build-time validation;
- game-owned locale resources and guide demo reference checks;
- theme token declarations checked against the current CSS;
- server/browser registry extraction behind explicit adapters;
- presentation facts on saves and completions;
- dependency/CSS/framework boundary enforcement, frozen exception lists and
  deliberate-violation tests;
- mandatory CI execution of manifest and architecture checks;
- preservation of the specification and Phase 0 evidence.
