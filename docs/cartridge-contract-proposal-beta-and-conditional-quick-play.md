# Contract decision record: beta declarations and conditional Quick Play fields

Status: **approved by the product owner on 2026-12-23 and implemented.** The
Phase 5 migration was approved and merged into `main` through PR #110, and
Phase 6 (2048) was approved and merged through PR #111 on 2026-12-27; Phase 7
has not started. The platform-owned strategic hint panel and runtime contract v3
are a separate owner-approved change on branch `agent/platform-hint-panel`,
awaiting preview and approval. The extension approval was limited
exclusively to the two optional manifest extensions described here:

1. beta declarations for Quick Play choices (`options.quickPlay.fields[].choices[].beta`)
   and built-in packs (`betaPacks: string[]`);
2. conditional Quick Play field visibility (`options.quickPlay.fields[].requires`),
   reusing the approved per-choice `requires` declaration shape.

The product owner gave this approval after being told that the Phase 5 migration
authorization did not approve contract changes, and stated that this approval
applies exclusively to these two extensions. It does not approve any other
manifest, runtime-protocol, presentation-contract, save-format, seed-format or
executable-game-contract change. The authoritative contract text is in
[cartridge-contract.md](cartridge-contract.md#dependent-quick-play-generation-options-conditional-fields-and-beta-declarations).
The earlier optional per-choice `requires` extension
([decision record](cartridge-contract-proposal-quick-play-dependencies.md)) is
unchanged. Manifest schema version 2, runtime contract version 2 and package
format version 1 remain unchanged. Nonograms' runtime package version 2 is the
existing prepared-level handoff metadata, not a contract change.

## Why the extensions were needed

Nonograms is a stable game that contains beta content. Its Color Quick Play
variation and the built-in Painted Aviary pack must remain visible only while
**Show beta games** is enabled; Classic remains available. Before this change
the manifest model had only per-game `beta`, and the legacy browser adapter
supplied a browser-only `packIsBeta` hook and a Color-specific Quick Play branch.
When Nonograms moved to the runtime package those browser hooks had to be
removed without changing the product's beta boundary, without marking the whole
game beta (which would hide Classic and change Library, Continue, leaderboards
and challenge rotation), and without a Nonograms-specific branch in generic
Quick Play or pack code.

Nonograms' Color Quick Play variation needs its own **Grid size** control
(5, 10 or 15), while Classic difficulty owns board size (5 for Easy, 10 for
Medium, 10 or 15 for Hard, 15 for Extreme and Genius) and Classic must not show
a Grid size control. The existing per-choice `requires` extension could say
which difficulty values are valid for a variation, but it could not hide a
whole field: the size field would still render, and a Classic assignment would
need a satisfiable default for a field it does not use. The product requirement
was a small, generic, data-only, optional and backwards-compatible way to offer
only valid combinations and avoid a Nonograms-specific platform branch. The
Color generator was not migrated to the newer Classic generator; the two
variations keep their separate generation context.

## Approved change

### 1. Beta declarations

- `options.quickPlay.fields[].choices[]` may carry an optional
  `beta: boolean`.
- The manifest may carry an optional `betaPacks: string[]` listing built-in pack
  IDs that are beta content within a stable game.

The declaration is data only. It does not change `manifest.beta` or a game's
stable/beta status, and it is not a parallel release-status system. Both
declarations use the existing account **Show beta games** preference (with the
existing test-environment default) and the platform's existing beta-preference
helper.

Semantics:

- a choice with `beta: true` is offerable only while Show beta games is on;
- a manifest without beta declarations behaves exactly as before;
- when Show beta games is off, the platform omits beta choices, resolves a
  previously selected beta choice to a valid non-beta choice, and does not
  persist a choice for a hidden field; a remembered value for a hidden field is
  retained only as form state and is never sent to generation;
- a pack ID listed in `betaPacks` is hidden from pack listings and pack routes
  while Show beta games is off; the manifest declaration replaces the
  browser-only `WebGame.packIsBeta` hook;
- beta declarations do not gate saved attempts, shared seed codes, historical
  results or leaderboard boards. Color seed codes remain accepted regardless of
  the beta preference, existing Painted Aviary pack levels and Color saves
  remain as before, and no per-board leaderboard filtering was added.

### 2. Conditional Quick Play fields

- `options.quickPlay.fields[]` may carry an optional `requires` object, reusing
  the approved per-choice declaration shape:

```ts
requires?: Record<string, CartridgeOptionValue[]>
```

It maps other Quick Play field keys to allowed values. There are no
expressions, callbacks, custom conditions or general-purpose rules engine, and
no separate `showWhen`/`visibleWhen` vocabulary.

Semantics:

- a field is active (offerable) only while every referenced field is itself
  active and currently has one of the listed values; choices with their own
  `requires` are offerable only under the same rules;
- inactive fields and their choices are hidden; inactive fields are omitted
  from the generation selection and their selected/default values are not sent
  to generation or used to satisfy dependencies;
- a multi-choice field filtered down to a single offerable choice is hidden as
  redundant (so Nonograms' Variation field is hidden when only Classic is
  offerable), and a field with no offerable choice is hidden;
- active fields still follow the existing per-choice filtering and
  nearest-valid-lower resolution in declared order, then the field's valid
  default, then the first valid choice;
- defaults must be satisfiable with beta on and with beta off; defaults for
  inactive fields are ignored for that check;
- the game remains authoritative: runtime generation, server-side validation
  and saves continue to reject invalid generation combinations.

Nonograms declares:

- `beta: true` on the Color choice of `variation` and
  `betaPacks: ["nonograms-color-aviary"]`;
- `requires: { variation: ["color"] }` on the `size` field;
- `requires: { variation: ["classic"] }` on the Extreme and Genius difficulty
  choices, using the previously approved per-choice extension;
- defaults `{ variation: "classic", difficulty: "Medium", size: 10 }`, which
  resolve to Classic + Medium + the unsent size on Classic and remain valid with
  beta off and on.

Classic keeps its newer v2 generator (difficulty owns size); Color keeps its
older v1 generator and separate size field. The Color generator was not
migrated.

## Validation

The manifest validator rejects:

- invalid `beta` values;
- duplicate `betaPacks` IDs, invalid pack identifiers, and `betaPacks` on a
  manifest that does not declare the `packs` capability;
- field-level and per-choice `requires` self-references, unknown fields, values
  that are not choices of the referenced field, and circular field
  dependencies;
- choices that cannot be offered in any complete active assignment with beta
  enabled (including a choice on a conditionally hidden field that can never be
  active);
- defaults that cannot be satisfied with beta enabled or with beta disabled.

The repository test additionally verifies that every declared beta pack ID is a
built-in pack of its own game. Manifests without the declarations are unchanged;
Sokoban, Sudoku, 2048, Zip and Minesweeper declare neither.

## Impact and backwards compatibility

- Both extensions are optional and data only. Existing manifests and older
  installed cartridges remain valid; a platform that does not understand them
  rejects a manifest that uses them rather than silently offering beta content
  or hidden fields.
- The per-choice `requires` semantics, including nearest-valid-lower
  resolution, are preserved. Sudoku's Mini dependency is unchanged.
- Manifest schema version remains 2; runtime contract version 2 and package
  format 1 are unchanged. There is no new runtime message, save field, seed
  format change, presentation-fact change or executable game-contract change.
- The platform's existing per-field Quick Play storage is used. Nonograms'
  legacy single JSON selection key is not migrated: saved selections start from
  the manifest defaults and are stored per field. This is a presentation
  storage consequence reported for Phase 5, not a new contract field.
- Hidden fields are not persisted, and hidden values never leak into generation.
  When a previously selected beta choice becomes hidden, its remembered value
  can return when the preference is enabled again; the active generation
  selection remains the resolved non-beta choice while it is off.
- Beta content declarations cover what the platform offers and lists. They do
  not delete or rewrite existing saves, attempts, share codes or leaderboard
  rows, and they do not change a game's beta/stable status.
- The platform-owned `Color` label was added to the shared standard platform
  vocabulary so platform surfaces (including leaderboards) can render Color
  Nonograms without duplicating a platform string in game locales. That
  vocabulary change is a platform presentation detail, not one of the two
  approved contract extensions.

## Alternatives considered

- **Game-id branches in Quick Play and pack listing.** Rejected; generic
  platform infrastructure must not branch on a game id, and Nonograms'
  `packIsBeta` hook had to be removed with the legacy browser adapter.
- **Mark Nonograms as `beta: true`.** Rejected; it would hide Classic and change
  Library, Continue, leaderboard and challenge behaviour, losing the approved
  beta boundary for Color only.
- **Make Color and Painted Aviary stable.** Rejected; the product decision is
  that Color remains beta within stable Nonograms and no beta/stable status
  change is authorized by a migration phase.
- **Accept an always-visible Grid size control.** Rejected; it would present a
  no-op control for Classic and keep a value in generation input that Classic
  ignores, contrary to the existing Classic-only-difficulty presentation.
- **A separate field condition system (`showWhen`/`visibleWhen`).** Rejected as a
  larger, duplicate declaration vocabulary. Extending the approved `requires`
  shape to fields keeps one small generic mechanism.
- **Per-choice `requires` on every size choice plus a "hide empty field" rule
  with relaxed defaults.** Rejected; that changes the semantics of the approved
  2026-12-22 extension and still cannot express the intended field contract as
  directly as a field-level declaration.
- **Migrate the Color generator to the v2 difficulty-owns-size generator.**
  Rejected for this phase; it would change Color board sizes, IDs, seeds and
  leaderboards and is a generator/product change, not a contract or migration
  prerequisite. Classic keeps v2 and Color keeps v1.
- **Server-side beta filtering of packs or boards.** Not needed for the approved
  requirement. The server remains authoritative for validation and results; the
  declaration controls platform Quick Play and pack presentation.

## Implementation and enforcement

- `packages/cartridge-sdk/src/manifest.ts` adds the optional per-choice `beta`,
  field-level `requires` (reusing the shared declaration schema) and manifest
  `betaPacks` fields.
- `packages/cartridge-sdk/src/quick-play-options.ts` owns generic active-field,
  beta filtering, satisfiability, resolution and validation helpers.
- `packages/cartridge-sdk/src/validation.ts` enforces the `betaPacks`
  capability/uniqueness rules and invokes the dependency checks.
- `apps/web/src/GameQuickPlay.tsx` hides inactive, empty, single-offer multi-choice
  and beta-disabled fields, omits hidden fields from generation input, keeps
  hidden remembered values out of persistence, and resolves stale selections.
- `apps/web/src/main.tsx`, `apps/web/src/game-web.ts` and
  `apps/web/src/registry.ts` replace `WebGame.packIsBeta` with the manifest
  `betaPacks` declaration for pack listings and routes.
- `packages/nonograms/cartridge.manifest.json` declares the beta Color choice,
  the Painted Aviary beta pack, and the Classic-only Extreme/Genius and
  Color-only Grid size dependencies.
- `packages/cartridge-sdk/src/quick-play-options.test.ts`,
  `manifest.test.ts` and `repository.test.ts` cover beta filtering, conditional
  field activation/omission, nearest-valid-lower resolution, stale selections,
  hidden-field persistence, satisfiability with beta on and off, invalid/cyclic
  references/beta values/pack declarations and beta-pack ownership.
  `tests/nonograms-smoke.mjs` covers the browser behaviour, and the Sudoku smoke
  and existing dependency tests guard the 2026-12-22 extension.
