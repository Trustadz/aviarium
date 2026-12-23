# Contract decision record: mandatory How to Play instructions

Status: **approved by the product owner on 2026-12-23 and implemented in PR
#109**. The approval is limited to the mandatory How to Play contract change
described here. The elapsed-time and pack findings from the earlier PR scope are
unchanged.

## Requirement and existing gap

The product-owner requirement is that every game must provide structured,
localized How to Play instructions and expose the corresponding menu action.
Interactive demonstrations remain optional. Written instructions must be
available offline without launching the game runtime.

The existing manifest contract treated `guide` as an optional capability. A
game could declare no guide content, omit the `how-to-play` menu action and
disable the guide capability. The platform already owns the guide page,
navigation, layout and styling, and guide sections already come from the
manifest and its localization resources, but that required content was not
enforced.

## Approved change

- Every manifest must contain structured, localized guide content and a
  `how-to-play` menu action.
- The `guide` capability flag remains in the optional-capability wire object for
  compatibility with existing runtime packages and protocol v2, but every current
  manifest must set it to `true`. How to Play is no longer an optional feature.
- Aviarium continues to own the page, navigation, layout, styling and
  presentation. Games continue to supply instructional content through the
  manifest and game-owned locale resources.
- Written guide content continues to render from static manifest data, including
  offline, without starting or requiring the runtime.
- Interactive demonstrations remain optional. Games that declare demos must
  supply valid game-owned implementations and the `guide-demo` runtime mode.
  Games without demonstrations must not require demo components, mappings,
  placeholder implementations or the `guide-demo` runtime mode.

## Backwards compatibility and versioning

- The manifest schema version advances from 1 to 2 because guide content is now
  required and the guide capability can no longer be disabled.
- The runtime contract version remains 2 and the package format remains 1. The
  runtime protocol, runtime package files and package versions are unchanged.
- Cached runtime packages do not embed the manifest. Existing deployed and cached
  packages therefore remain compatible: they retain runtime contract version 2,
  and the optional-capability `guide` field remains in the runtime wire shape.
- All six shipped manifests already contain guide content, the `how-to-play`
  action and `guide` set to true. Their manifests now declare schema version 2.
- The gameplay, visual presentation, timer and pack implementations are not
  changed.

## Alternatives considered

- Leaving guide optional would not meet the product-owner requirement.
- Removing `guide` from the optional-capability wire object would break existing
  cached runtime packages that parse that object and would require a runtime
  contract change for no user-facing benefit.
- Replacing the manifest guide content with runtime-only content would make
  written instructions depend on launching the game and would violate the
  offline/platform-rendered requirement.

## Implementation and enforcement

- `packages/cartridge-sdk/src/manifest.ts` makes guide content required and
  raises the manifest schema version; `validation.ts` requires the guide
  capability, guide content, the menu action and the demo-mode/demo-reference
  relationship.
- `packages/cartridge-sdk/src/manifest.test.ts` and
  `packages/cartridge-sdk/src/repository.test.ts` cover missing content and menu
  actions, written-only guides, demo implementations, demo mode requirements and
  the absence of demo infrastructure for written-only games.
- `packages/cartridge-sdk/src/generator.test.ts` covers build-time rejection of
  missing guide content.
- The cartridge contract, migration architecture, game contract, new-game rules,
  interactive-guide guidance, testing guide and permanent agent instructions are
  updated.
