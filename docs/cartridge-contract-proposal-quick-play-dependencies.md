# Contract decision record: dependent Quick Play option availability

Status: **approved by the product owner on 2026-12-22 and implemented on branch
`agent/cartridge-phase4`**. The approval was limited to the optional per-choice
`requires` manifest extension described here. The authoritative contract text
is in [cartridge-contract.md](cartridge-contract.md#dependent-quick-play-generation-options-conditional-fields-and-beta-declarations).
No runtime protocol, save format, seed format or executable game contract was
changed. The manifest schema was raised to version 2 by the separately approved
mandatory How to Play contract change; this record's version note describes the
state at this extension's approval.

## Why the extension was needed

Sudoku's manifest declares one `size` field (Classic 9, Mini 6) and one
`difficulty` field (Easy through Genius). Mini Sudoku supports only Easy and
Medium. The flat Quick Play choice contract could not express that dependency,
so the platform rendered Mini with invalid difficulty choices. The runtime
rejected Mini/Hard, leaving the player with a combination that could not start.

The product requirement was to offer only valid combinations, let the game own
which combinations are valid, and avoid a Sudoku or Mini-specific platform
exception.

## Approved change

`options.quickPlay.fields[].choices[]` may carry an optional declarative
`requires` object:

```ts
requires?: Record<string, CartridgeOptionValue[]>
```

It maps other Quick Play field keys to allowed values. A choice is offerable
only while every referenced field currently has one of those values. There are
no expressions, callbacks, conditions, or general-purpose rules engine.

The manifest validator rejects self-references, unknown fields, values that are
not choices of the referenced field, circular field dependencies,
unsatisfiable choices and unsatisfiable defaults. The generic platform
resolver:

- filters offered choices against the current selections;
- resolves a previously selected value that has become unavailable to the
  nearest valid lower choice in declared order, otherwise to the field's valid
  default, then the first valid choice;
- persists the resolved values in the existing per-field Quick Play storage;
- resolves stale saved selections as well as user changes.

Sudoku declares `requires: { size: [9] }` on its Hard, Extreme and Genius
difficulty choices. Mini then offers Easy and Medium only. The generator,
`quickPlayOptionsSchema`, seed format, saves and server/runtime validation are
unchanged and remain authoritative.

## Backwards compatibility

- Manifests without `requires` behave exactly as before; the other games were
  not modified.
- Older installed cartridges remain valid.
- At the time of this extension the manifest schema version remained 1; it was
  later raised to 2 by the separately approved mandatory How to Play change. The
  field is optional and the schema is strict: a platform that does not understand
  the extension rejects a manifest that uses it rather than silently offering
  invalid combinations.
- The platform now depends on this manifest extension for Quick Play; no
  runtime protocol or package contract version was bumped.

## Alternatives considered

- A Mini-specific platform filter was rejected because it would violate the
  no-game-id-branches rule.
- Removing difficulties from the shared field would remove valid Classic
  choices or require separate fields and labels.
- Filtering only at generation time would still show invalid choices and allow
  stale values.
- Exposing the executable challenge-option groups to the browser was rejected
  as a larger cross-process contract extension.

## Implementation and enforcement

- `packages/cartridge-sdk/src/manifest.ts` adds the optional per-choice
  `requires` schema.
- `packages/cartridge-sdk/src/quick-play-options.ts` owns the generic
  availability, resolution, satisfiability and validation helpers.
- `packages/cartridge-sdk/src/validation.ts` invokes the cross-field validation.
- `apps/web/src/GameQuickPlay.tsx` filters choices, resolves stale/user
  selections and persists them.
- `packages/sudoku/cartridge.manifest.json` declares the Mini dependency.
- `packages/cartridge-sdk/src/quick-play-options.test.ts`,
  `manifest.test.ts` and `tests/sudoku-smoke.mjs` cover valid choices,
  resolution, stale storage, cycles, invalid references, unsatisfiability and
  default consistency. Runtime and server validation regression tests remain
  green.
