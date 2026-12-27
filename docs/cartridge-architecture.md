# Aviarium — Game cartridge architecture migration

> Repository note: the approved architectural requirements and phase plan are
> preserved here. Section 3.20 was strengthened by product-owner direction to
> record the permanent approval rules, section 3.14 records the Phase 4
> product-owner direction for the shared gameplay header and control variants,
> and section 3.15 records the 2026-12-23/2026-12-24 strategic hint interaction
> direction and the 2026-12-26 platform-owned strategic hint panel direction.
> Sections 3.11 and 4 make the product-owner active elapsed-time requirement
> explicit; this clarifies the required attempt `elapsedMs` and adds no field,
> protocol or schema. The mandatory How to Play contract change separately
> approved by the product owner on 2026-12-23 requires written guide content and
> a menu action for every game; interactive demos remain optional and manifest
> schema version 2 records the change. Two optional manifest extensions for beta
> content and conditional Quick Play fields were approved by the product owner
> on 2026-12-23 for Phase 5; that approval is limited exclusively to those
> extensions and is recorded in
> [the beta and conditional Quick Play decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
> The implementation baseline was refreshed after Phase 4, after Phase 5
> merged, for the platform hint panel, after Phase 6, after Phase 7 and for
> Phase 8: Phases 1–7 are complete and merged (Phase 4 through PR #108, Phase 5
> through PR #110 on 2026-12-26, Phase 6 through PR #111 and Phase 7 through PR
> #115 on 2026-12-27). The platform-owned strategic hint panel was separately
> approved by the product owner on 2026-12-26 and merged into `main` through PR
> #113. Phase 8 (Minesweeper) was authorized by the product owner on 2026-12-27
> and is implemented locally on branch `agent/cartridge-phase8`; it awaits
> product-owner preview, review and approval. The opening status and final
> "Current implementation baseline" reflect this rather than the original
> pre-Phase-1 assignment. The phase plan below remains the approved sequence and
> working rules; do not implement a later phase without explicit approval.

You are a senior software architect and full-stack engineer working in the Aviarium repository.

This prompt is the final authoritative migration specification. It supersedes all previous migration prompts and is self-contained for a new conversation.

Status: the architecture and Phase 0 direction have been accepted by the product owner. The implementation baseline is Phases 1–7 complete and merged (Phase 4 through PR #108, Phase 5 through PR #110 on 2026-12-26, Phase 6 through PR #111 and Phase 7 through PR #115 on 2026-12-27), with the separately approved platform-owned strategic hint panel merged through PR #113. Phase 8 (Minesweeper) was authorized by the product owner on 2026-12-27 and is implemented locally on branch `agent/cartridge-phase8`; it awaits product-owner preview, review and approval. The mandatory Phase 2 real-device gate and the security and beta clarifications below were satisfied for the completed phases. The phase plan remains the approved sequence. The platform hint panel change is not a migration phase.

Supporting evidence: the Phase 0 experiment report and artifacts in the preflight experiment directory (`experiments/cartridge-preflight/`). The standalone experiment is supporting evidence, not proof that the production implementation works.

## Purpose and current state

Refactor Aviarium into a platform that hosts independent, isolated games.

The mental model is a game console with interchangeable cartridges:

- Aviarium is the console.
- Each game is a cartridge.
- The platform–game contract is the cartridge slot.
- Neither side reaches inside the other.
- Games cannot interfere with other games.

Aviarium is developed and maintained by AI coding agents. Boundaries must be technically enforced, not merely documented.

This is a staged migration. Implement only the currently authorized phase, if any; the phase plan below is retained for the approved sequence. Stop after that phase, report, and wait for explicit instruction. Do not continue into later phases.

Phase 0 feasibility is complete. It established the browser execution mechanism below. The previously considered approach of navigating a sandboxed iframe to a same-host game URL and relying on the parent service worker for offline delivery was not viable: opaque-origin sandboxed documents are not controlled by the parent service worker and cannot construct workers from same-origin script URLs. Do not reintroduce that approach without new evidence.

## 1. Governing principles

- Prefer simplicity over theoretical extensibility.
- Every architectural layer must justify itself through a current requirement.
- Reuse existing infrastructure and gameplay logic.
- Share game-agnostic SDKs, utilities and UI components.
- Do not introduce dependencies between individual games.
- Keep the platform–game contract small.
- Do not design capabilities for games that do not yet exist.
- Do not create a framework within a framework.
- Do not create a universal UI description language, toolbar extension framework, tutorial framework or hint engine.
- Prefer removing unnecessary code over adding layers that hide problems.
- The result must be easier to understand and maintain than the architecture it replaces.
- This is an architectural refactor, not a product redesign or gameplay rewrite, except where product requirements below explicitly add capabilities.
- Technical implementation decisions within the approved architecture may be made autonomously. Material deviations require product-owner approval.
- Pause, test completion and the standard gameplay top bar are intentional product requirements. They apply to all future games and supersede earlier preservation of per-game capability differences.
- Browser isolation is a correctness and isolation boundary for first-party game code, not an anti-cheat or anti-malware guarantee. Server-side validation and normal platform API security remain authoritative.
- Never treat browser isolation or CSP as permission to weaken server authentication, authorization or validation.

Required execution principles:

- **One browser execution architecture.** All browser-side game-specific code—gameplay, generation, seed parsing/validation, pack interpretation, guide demonstrations, test completion and other game-specific computation—executes inside the isolated game runtime.
- **No second browser computation runtime.** Gameplay, seed review, read-only review, guide demos and test completion use modes of the same runtime mechanism.
- **Trusted server definitions are separate.** Server-side game rules, generation, validation and result interpretation remain in-process behind generic endpoints.
- **Data is not executable UI.** Shared surfaces consume validated manifests, presentation facts, localization resources and guide content. They do not execute game components, CSS, markup or callbacks.
- **The platform may supply cartridge resources, but it must not execute or interpret game logic.** Supplying a verified game package to its isolated runtime is allowed; importing, evaluating or simulating game-specific logic in the platform is not.
- **Do not build speculative infrastructure** for a possible future game or deployment trouble. Add an extension only for a demonstrated current requirement, with approval.

## 2. Preconditions

- Start from latest `main`, including the merged Library presentation and Continue artwork changes.
- Studio authoring removal is a precondition for Phase 1. It does not block the completed Phase 0 experiment.
- Pack playback, published packs, built-in packs, saves and pack data remain supported.
- Studio authoring and game-specific editors remain out of scope.
- Game tags remain removed; do not reintroduce them.
- Static artwork replaces live board previews on shared surfaces, including Library, Library Hero, Continue, History and pack navigation. Do not add dynamic thumbnails or preview-generation subsystems.
- Interactive guide examples remain supported through the isolated demo-runtime mode.
- Preserve unrelated repository changes.
- Follow `AGENTS.md` for branch management, PRs and approvals. Do not assume or request an exception.
- Do not push, open or update a PR, merge or publish without explicit approval.
- Inspect the actual repository before making assumptions.
- Inventory the existing supported browser and device environments. Preserve them; do not arbitrarily expand or reduce them.
- Do not change a game's beta or stable status as part of this migration unless explicitly instructed.

## 3. Target architecture

### 3.1 Infrastructure and environments

- One repository, one npm workspace, one Fastify backend, one PostgreSQL database and one deployment pipeline **per deployed environment**.
- Test and production are independently configured deployments. They must have distinct public origins and databases.
- All games remain first-party.
- Do not introduce microservices, additional running backend services, separate databases per game, independent game authentication or network service discovery.
- Server-side game rules, generation, validation and result interpretation remain in-process behind generic game endpoints.
- This infrastructure constraint does not prohibit independently deployed test environments.

### 3.2 Browser runtime: platform-supplied isolated cartridge

The runtime must be an opaque-origin isolated document. The platform initializes it from verified cartridge resources; it must not rely on the runtime navigating to a same-host game URL or on the parent service worker controlling that runtime.

Demonstrated mechanism:

- The platform stores the downloaded game package in browser storage it controls (for example, Cache Storage).
- At launch, the platform verifies the package and creates an isolated `iframe` with `sandbox="allow-scripts"` and **no `allow-same-origin`**.
- The platform initializes the runtime from the cached package: the package's runtime shell, a self-contained JavaScript entry module, its CSS, its worker code and its declared assets.
- The platform may generate the runtime document itself (for example with `srcdoc` or an equivalent isolated document mechanism) rather than serving a game URL.
- The platform applies a restrictive Content Security Policy. In the demonstrated mechanism this included a nonce for the platform-inserted inline module, inline styles, data/Blob image assets, Blob workers and no network connections, frames, objects, forms or base changes. Blob script sources are allowed only when the platform has a declared module-chunk delivery mechanism; self-contained bundles do not require them.
- The platform supplies worker code and declared assets through the approved resource mechanism. The runtime creates its worker from a Blob URL and resolves assets from platform-supplied data/Blob URLs or a declared resource map.
- The platform must not expose a general-purpose resource-fetching or platform API proxy. It may supply only resources belonging to the current verified game package and runtime instance.

The direct approach tested in Phase 0—`<iframe sandbox="allow-scripts" src="/cartridge.html">` with the parent service worker expected to serve the runtime and its assets offline—is rejected. It failed because:

- an opaque-origin sandboxed document has no access to `navigator.serviceWorker` and is not controlled by the parent service worker;
- the document cannot construct a worker from a same-origin script URL;
- offline relaunch of the direct runtime did not execute.

Do not build the production architecture around that failed-direct-URL pattern.

Constraints and rules:

- Each game package must be a self-contained runtime: its main JavaScript entry must execute without importing same-origin script URLs, and its worker code must be self-contained. External module URLs and worker URLs do not work inside the opaque sandbox.
- The build may bundle the shared game-agnostic design system and other dependencies into each cartridge. This is the expected way to keep the runtime compatible with the platform-supplied mechanism.
- Additional module chunks may be delivered as Blob URLs only if the platform has a defined, resource-scoped delivery mechanism for those chunks. Do not rely on same-host/chunk URL loading. Do not add speculative chunk infrastructure for a game that does not require it.
- CSS and other assets must similarly be self-contained or delivered through the declared package resource mechanism. Do not rely on the runtime fetching same-origin asset URLs.
- The runtime has no persistent browser storage, Cache Storage, service worker, cookies or IndexedDB. The platform owns persistence, caching, synchronization and installation.
- The runtime must not receive session cookies or have a live authenticated connection to platform APIs.
- The platform's service worker may cache the platform shell and downloaded game packages. It must not be required to intercept the opaque runtime's network requests.
- The platform may serve the game package as a downloaded artifact and then read it from the platform's cache to initialize the runtime. The game must not need network access for normal execution.
- A same-host sandbox with a generated document is the demonstrated mechanism. A separate dedicated static origin is not required for the current requirements. If a future demonstrated constraint requires one, obtain approval before introducing it.
- The sandbox and CSP do not fully prevent a document from navigating itself or performing top-level/platform requests by other browser mechanisms. This is an accepted limitation for first-party games. Browser isolation is an architectural boundary, not an anti-malware or anti-cheat sandbox; acceptance does not require blocking every self-navigation.
- Do not use browser isolation as API authorization. Runtime navigation and resource requests must not be able to obtain unauthorized access to protected platform data, perform unauthorized platform actions or gain authenticated access to platform APIs through self-navigation or other browser mechanisms. Keep platform session cookies appropriately scoped (the current platform uses `SameSite=Lax`), and retain normal server-side authentication, authorization, CSRF and API protections. Do not rely on GET requests for state changes. Do not add disproportionate security infrastructure to block every possible self-navigation.
- Browser isolation prevents direct DOM/storage intrusion; it does not guarantee that a game will suspend its own JavaScript. Game suspension remains a contract obligation verified by tests.
- Accessibility, reader mode and platform-controlled presentation must remain possible without giving the runtime platform access.

The runtime's browser execution context is the cartridge. The platform decides whether and how to create it, supplies its resources, controls its lifecycle and validates its messages.

### 3.3 Game-content surfaces and runtime lifecycle

A game-content surface executes exactly one game runtime instance. Allowed surfaces:

1. Gameplay/player.
2. Platform-owned pause state for that active gameplay runtime.
3. Result sheet while that game's board remains visible beneath it.
4. Read-only game review.
5. Seed review where game-specific validation or generation is required before gameplay.
6. A guide interactive example.

Platform chrome, navigation, menus, Library, Continue, History, leaderboards, Challenge listings, pack navigation and guide page text must render without a game runtime.

A platform page may embed a scoped game-content surface. If the runtime is unavailable, the page must render with a fallback.

Lifecycle:

- An **active** runtime is executing gameplay.
- A **suspended** gameplay runtime may remain mounted because the player has not left; its gameplay is paused and the platform owns the paused presentation.
- An **inactive** runtime has been left and must be destroyed.
- A suspended runtime is not an inactive runtime.
- Destroy the runtime and its container when leaving the game/review surface; terminate/clean up workers, timers, listeners and channels; reject messages from a destroyed or superseded runtime.
- Do not keep inactive games running in hidden iframes.
- Do not use a hidden runtime solely for computation. Game-specific computation belongs in a visible game-content surface or is deferred.
- Demo and seed-review modes must not create attempts, saves, completions, leaderboard entries or Challenge claims.
- The result-sheet exception keeps the gameplay runtime mounted only while the board is visible beneath the overlay.

### 3.4 Offline-first architecture and asset packages

Offline operation is a core product requirement.

- Design isolation around offline operation from the start.
- Prefer a single network origin when it satisfies isolation, offline, browser compatibility and worker requirements.
- Prefer centrally managed game downloads, caches, storage and synchronization.
- Treat a downloaded game package as a self-contained, versioned cartridge that launches without network access.
- Do not require per-game service workers or storage systems unless a demonstrated requirement requires them.
- Preserve downloaded assets across runtime teardown.
- Keep downloads separate from player saves. Removing a download must preserve saves.
- Preserve saves, metadata, artwork, shared-surface translations, guide static content and presentation facts needed by shared surfaces.
- Do not promise offline availability beyond what browsers guarantee after cache eviction.

The Phase 0 mechanism uses the platform's service worker for the application shell and the platform's Cache Storage for downloaded package resources. The platform reads cached package resources and initializes the isolated runtime. The opaque runtime itself is not a service-worker client and does not fetch its own assets.

When an inherited legacy browser game migrates to a packaged runtime, an existing legacy download cache for that game is migrated on an online check. The platform stores the packaged runtime first and removes the old cache only after that succeeds; an offline or interrupted attempt leaves the old cache for the next check, and saves remain in IndexedDB independently. This is platform service-worker behaviour and needs no cartridge contract field.

Preserve offline behaviour for launching games, switching games, closing and reopening the installed PWA, offline generation, resuming saves, offline completion and synchronization, game and application updates, reconnect, shared surfaces, guide content/demos, seed review and language switching.

Asset packages:

- Verify a complete, versioned package before activation.
- Do not discard a working package before its replacement is verified.
- Use the existing application and asset-update architecture for genuine runtime incompatibilities.
- Do not force a game download solely because shared component styling changed.
- A previously downloaded compatible game package may retain older shared components and remain playable.
- Do not activate a package that is incompatible with the current runtime contract or otherwise unsafe.
- Preserve a previously working offline installation across interrupted updates.
- Account for browser storage eviction.
- All newly built packages use the current approved shared design system. Games may not independently fork, vendor or deliberately retain outdated shared component implementations.
- Do not introduce a separate design-system version-management framework. Visual consistency, runtime contract compatibility, save compatibility and application/asset version compatibility are distinct concerns.

Evaluate isolation options in this order:

1. The demonstrated platform-supplied opaque runtime with centrally managed offline packages.
2. Other centrally managed delivery retaining browser-enforced isolation.
3. Dedicated static origins only if necessary, without another running backend service.

Use the simplest approach that demonstrably satisfies the requirements. Phase 0 established that the first approach works.

Script-initiated network access from the runtime must be restricted. Games must not make arbitrary script-initiated external network requests or gain authenticated access to platform APIs. Their runtime resources come from the platform. Aviarium handles authenticated communication.

The runtime can navigate itself, so browser isolation cannot guarantee that every navigation is blocked. The security acceptance is that runtime navigation and resource requests cannot obtain unauthorized access to protected platform data, cannot perform unauthorized platform actions and cannot gain authenticated access to platform APIs through self-navigation or other browser mechanisms. Script-initiated network restrictions remain enforced. Existing authentication, authorization, session-cookie security (including SameSite), CSRF and API protections remain intact. The limitations of browser-enforced isolation must be accurately documented. Do not introduce disproportionate security infrastructure to address the documented self-navigation limitation.

Use production builds for offline verification. Real-device verification is a mandatory Phase 2 approval gate; desktop WebKit, mobile emulation and browser-level offline simulation do not substitute for actual installed-PWA testing. Preserve the existing BOOX and other documented compatibility expectations. Distinguish desktop browser, mobile browser, emulated mobile, real-device and unverified behaviour.

### 3.5 Ownership

Aviarium exclusively owns:

- Library and game cards.
- Game menus.
- Continue and History.
- Guide page chrome, layout and navigation.
- Player shell, the standard top bar, navigation and lifecycle controls.
- Pause screens, confirmation dialogs and overlays.
- Result sheets and shared celebrations.
- Leaderboards, Daily Challenges and pack navigation.
- Authentication, accounts, saves, synchronization, offline installation and shared settings.
- Standard platform labels, formatting and navigation copy.
- The runtime host, package delivery and lifecycle.

Aviarium owns markup, CSS, typography, responsive behaviour, focus handling, reader mode, reduced motion and interaction states for these surfaces.

Games own:

- Board and gameplay surface.
- Rules, mechanics, generation and game-specific validation.
- Gameplay animations and game-specific visual elements.
- Game-specific state and save formats.
- Game-specific browser computation.
- Game-specific interactive elements, such as cells, tiles, board pieces and characters.
- Game-specific localization and guide content.
- Presentation facts supplied to the platform.
- User-facing seed production and interpretation.
- Test completion for their own gameplay.

The shared design system and its ownership boundaries are defined in section 3.14.

No live game runtime is started to render cards, Continue, History, Library Hero, pack navigation, leaderboards or menus.

### 3.6 Manifests, packaging and build-time registration

Replace the executable browser registry with data-only manifests and generated registration.

A game package manifest describes, where applicable:

- stable game identifier;
- title and description;
- artwork references;
- game-owned localization resources;
- required structured guide content with optional demo-example references;
- validated light and dark theme palette tokens;
- supported capabilities, gameplay modes and option schemas;
- optional declarative Quick Play choice dependencies, conditional field visibility and beta content declarations (`choices[].beta`, `betaPacks`), as described in section 3.16.1;
- declarative menu actions;
- supported runtime modes and package/runtime versions;
- supported standard gameplay controls and test-completion capability;
- the runtime shell, self-contained JavaScript entry, styles, worker and assets needed to initialize that runtime;
- declarations of package resources the runtime may resolve;
- supported contract versions and offline asset information.

Only include fields required by current games. Omit audio fields unless a current game requires audio.

The package's runtime entry must be self-contained for the demonstrated mechanism. The platform must be able to initialize the runtime from the package resources without the runtime importing same-origin script or worker URLs.

The platform may read, verify and supply declared package bytes. It must not import, evaluate or simulate game-specific logic.

Use build-time discovery. Validate duplicate identifiers, missing assets, invalid manifests, unsupported capabilities and incompatible contract or runtime versions.

Do not introduce runtime self-registration, remote service discovery, an external marketplace or arbitrary external API endpoints.

Shared surfaces must not execute game runtimes or make live requests to individual game services.

### 3.7 Presentation facts for inactive surfaces

For shared surfaces that function without an active runtime, define a small, platform-owned, versioned presentation-data contract.

Games supply relevant facts with checkpoints, completions, levels and pack data where applicable. Aviarium stores and renders them.

- Prefer structured, language-independent values.
- Game-specific labels resolve from game-owned localization resources.
- Do not duplicate authoritative gameplay state.
- Presentation data must not determine leaderboard eligibility or replace server validation.
- Do not use it to transport HTML, CSS, layout, arbitrary prose or executable UI.
- Continue, History, leaderboards and pack navigation must render without a runtime.
- Presentation data needed offline must be available offline.
- Historical saves without it remain usable with platform fallbacks.
- Enrich missing historical metadata where appropriate without requiring a runtime.

### 3.8 Guides, demo runtimes and localization

Every game must supply structured, localized How to Play content and a `how-to-play` menu action. Aviarium owns the guide page chrome, navigation, typography and layout. The written guide renders from static manifest and locale data, including offline, without starting a runtime.

Interactive examples remain optional. A game that provides them supplies demo-example references and game-owned implementations. Examples that require game logic execute in an isolated demo runtime using the same platform-supplied host and protocol. A game without demonstrations needs no demo components, mappings, placeholder implementations or `guide-demo` runtime mode.

- Demo runtimes are active only while the example is displayed.
- Destroy them when no longer needed.
- They never create attempts, saves, completions, leaderboard entries or Challenge claims.
- They receive no authenticated platform API access.
- They use no separate isolation framework.
- Prefer one demo entry per game, parameterized by example ID.
- Do not build a general tutorial engine or UI description language.
- Guide page chrome and static guide content render without the runtime.
- Guide examples work offline when the game package is available.

Localization:

- Aviarium owns standard controls, shared interfaces, formatting, navigation and common platform vocabulary.
- Games own game-specific English and Dutch content.
- Language switching works offline.
- Shared surfaces resolve translations without an active runtime.
- Game-owned localization resources required by shared surfaces are available to the platform build/cache, including offline.
- Shared design-system components use platform-owned standard labels.
- Game-specific labels come from game resources.
- Stored presentation facts remain language-independent where practical.
- Define a fallback chain and avoid raw message keys.
- Avoid duplicating the same platform-owned string in game packages.
- Games may reference shared standard vocabulary; truly game-specific terms remain game-owned.
- Adding a game does not require generic platform implementation changes.
- Adding a language requires platform and game locale resources plus locale registration, not changes to shared component implementation or game logic.

### 3.9 Communication contract

Use a small, typed, versioned message protocol.

Support current requirements, including:

- initialization and compatibility negotiation;
- runtime mode and capability negotiation;
- initial/restored game state;
- attempt start/restore;
- checkpoints and acknowledgements;
- completion and result submission;
- milestones and shared celebrations;
- pause, resume and platform suspension;
- reset, new-game and control requests;
- settings and accessibility preferences;
- read-only review, seed review and demo modes;
- current control availability and paused/suspended state;
- game-supplied share payload data;
- package resource delivery for declared runtime assets;
- test-environment identity and test-completion capability;
- runtime errors and shutdown.

Validate schemas, allowed operations, runtime identity, mode, attempt identity and channel ownership. Reject duplicate, delayed, invalid and stale messages. Restrict communication to the current runtime instance.

Do not expose general-purpose RPC, arbitrary platform methods, unrestricted storage, account credentials or privileged APIs. Aviarium handles authenticated requests. The game runtime must not be able to request arbitrary resources through the platform; it may receive only the declared resources of its current verified package.

Runtime modes must reject state-changing operations not permitted by that mode. In particular:

- demo and seed-review modes cannot create attempts, saves, leaderboard entries or Challenge claims;
- the platform controls gameplay Pause/Resume and platform suspension;
- game shortcuts for platform-owned controls request the platform action instead of bypassing confirmation;
- test completion is test-environment only and platform-authorized;
- share data is supplied by the runtime through the contract;
- package resource access is restricted to the current package's declared resources.

Do not add one message per control or a general toolbar protocol. Use a fixed control set and compact state updates.

### 3.10 Player shell, top bar and standard controls

The platform owns the gameplay top bar. It is rendered outside the game runtime and uses the game's validated theme colours.

Initial order:

**Back/navigation | Auto Solve | Reset | Share | Pause/Resume**

- Back remains in its normal navigation position.
- Auto Solve is always the leftmost action when present.
- Auto Solve appears only in test environments.
- Reset and Share appear only for games that support them.
- Pause/Resume is available for every game during applicable gameplay states.
- Do not display empty placeholders for unsupported controls.
- Preserve the relative order of available controls.
- Exact spacing, dimensions and final placement within the standard bar may be refined through play-testing; control placement is a platform design decision.
- After completion, retain applicable Back and Share functionality. Reset, Pause and Auto Solve are no longer actionable.
- While paused, keep Back, Resume and applicable Share available. Reset and Auto Solve are disabled while paused.
- Pause is unavailable after completion, during read-only review, seed review and guide demonstrations.
- Remove Leaderboard navigation from the gameplay top bar in every game. Keep result-sheet comparisons and leaderboard access from non-gameplay surfaces.
- Remove the unreachable Settings control and unused Finish functionality.
- Do not move Hint, Undo/Redo, number pads, directional controls, flag mode or other game-specific controls into the platform top bar.
- The top bar uses each game's approved theme colours; everything else about its presentation and behavior belongs to Aviarium.
- Do not create a general-purpose toolbar extension framework.

Games provide only:

- supported capabilities;
- current action availability;
- relevant gameplay state;
- validated theme colours.

Games do not determine top-bar markup, layout, styling, icons, spacing, control order or shared interaction behavior.

### 3.11 Pause and resume

Pause and Resume are mandatory for every game and every future game.

Platform responsibilities:

- Render the Pause/Resume control in the platform top bar.
- Render the platform-owned paused-state presentation.
- Hide the game board and gameplay information from view and assistive technology.
- Block gameplay input.
- Suspend platform overlays/dialogs that stop time.
- Own automatic visibility/background pause.

Game responsibilities:

- Actually suspend gameplay mechanics, timers, animations and progression.
- Stop active gameplay time and all relevant timers, including hint cooldowns.
- Record active gameplay time in the attempt's required `elapsedMs`, including
  when no timer is displayed and when the primary result is not time. Timer
  visibility and whether elapsed time contributes to scoring are separate
  choices; neither may stop or suppress the recording.
- Preserve the current attempt and gameplay state.
- Resume the same attempt from the same state.
- Checkpoint active time/state as needed so closing or backgrounding the app while paused preserves the attempt.

Requirements:

- Pause is available in active gameplay, including Challenge and replay attempts. Existing hide-in-challenge Pause behavior is superseded.
- Pause is unavailable after completion, during read-only review, seed review and guide demonstrations.
- No separate pause screens inside individual games.
- A paused gameplay runtime may remain mounted behind the platform paused state. It is active-but-suspended, not inactive. Do not require destroying and restoring the runtime merely to implement Pause.
- Destroy the runtime when the player leaves the game or review surface.
- The platform owns automatic pause when the document loses visibility/is backgrounded. Returning shows the paused state and requires explicit Resume. This supersedes per-game auto-resume behavior.
- Preserve existing window-blur pause behavior where applicable, routed through the platform pause mechanism. Do not introduce universal window-blur pausing.
- Platform-owned dialog/overlay suspension must not leave the board visible while active time is stopped. This includes Reset confirmation and similar dialogs.
- While paused, Back, Resume and applicable Share remain available. Reset and Auto Solve are disabled.
- The platform must not claim it can force a non-cooperative game to stop JavaScript while mounted; this is a contract/conformance obligation. Do not weaken the requirement because of that limitation.
- Hint cooldown handling is game-owned or provided by a shared game-agnostic timing utility, not managed by the platform. Pause suspends the cooldown; a cooldown with ten seconds remaining resumes with ten seconds remaining. Do not introduce a universal timer framework merely to support hint cooldowns. If pause-aware cooldowns prove disproportionate or require weakening a boundary, report the issue and propose a proportionate exception.

### 3.12 Reset

Reset is mandatory only for games for which it provides legitimate gameplay value, and is currently required for:

- Sudoku.
- Nonograms.
- Sokoban.
- Zip.

Reset is not supported for:

- Minesweeper — remove its existing reset functionality entirely; do not retain it under another name.
- 2048.

Reset semantics:

- Restore the board to its initial playable state.
- Preserve the attempt identity.
- Preserve elapsed time.
- Preserve existing hint accounting and applicable leaderboard/Challenge restrictions.
- Require a platform-owned confirmation dialog.
- Not create a new attempt.
- Not provide a way to circumvent ranking restrictions.

Requirements:

- The platform owns the Reset control and confirmation dialog.
- The game performs the actual reset operation.
- Reset keyboard shortcuts request the platform-owned action and do not bypass confirmation.
- A platform confirmation dialog that suspends time must also hide gameplay information; the board must not be available to study without accumulating time.
- After completion, Reset is not actionable.
- Reset remains an optional future capability where mechanics justify it.
- Distinguish Reset from starting a new game; “New game” creates a new attempt.

### 3.13 Test environment and test completion

Test completion is mandatory for every existing and future game.

Use Aviarium’s existing `TEST_ENVIRONMENT` environment mechanism as the single environment authority. Do not introduce a second configuration flag, a database identification system, elaborate per-result provenance tracking, deployment-verification infrastructure or a test-assisted ranking framework.

Deployment responsibility:

- Test and production deployments must have separate databases and public origins.
- Correct deployment configuration is primarily the server operator's responsibility.
- Document this requirement.
- Do not overengineer the application to compensate for an operator incorrectly configuring a production deployment as a test environment.
- If an actual application-level bug permits test-generated data to cross into a correctly configured production environment, fix that bug proportionately.

Test completion requirements:

- Test completion is available and executable only in test environments.
- Production must not expose or dispatch the testing operation.
- All games implement an appropriate test-completion capability.
- For puzzle games, test completion should solve the current puzzle.
- For games where solving is not meaningful, it may generate a plausible result within a reasonable range.
- Test completion need not be sophisticated; its purpose is testing completion flows, result sheets, leaderboards and Daily Challenges.
- Test completion is a platform-authorized command to the game runtime, not a player-facing game control.
- Test-generated results must be permitted to populate test leaderboards and test Challenge standings.
- Do not introduce a blanket rule making test-generated results ineligible in test environments.

Offline and environment association:

- Ensure offline test-environment identity and queued synchronization are handled correctly.
- The server-confirmed test-environment identity must be retained per installed origin for offline operation; an offline test PWA must still know it is a test environment.
- Test completions and queued data remain associated with their originating environment during normal application operation and sync only to that environment.
- Do not lose test-environment identity merely because the application is offline.
- Do not introduce a new database/env-tracking system to protect against operator misconfiguration. Use the existing environment identity and normal per-origin browser storage.
- The platform top bar exposes Auto Solve only in test environments. The game performs the actual test completion.

### 3.14 Shared gameplay design system

Establish three distinct boundaries:

A. **Platform-owned interfaces**

Aviarium exclusively owns:

- top bar;
- menus;
- pause screens;
- confirmation dialogs;
- result sheets;
- shared navigation and other platform surfaces.

Games provide capabilities, data and theme tokens. They do not control the implementation or presentation of these interfaces.

B. **Platform-supplied shared components**

Aviarium supplies a small, reusable, game-agnostic design-system package.

Where a game uses a conventional interface control for which an approved shared component exists, the game must use that component. This is both a supplied implementation and an enforced development standard.

Standardize applicable aspects of conventional controls:

- button shapes;
- typography;
- padding and spacing;
- control dimensions;
- icon sizes;
- hover, active, focus and disabled states;
- accessibility and touch targets;
- reader mode;
- reduced-motion behavior;
- common interaction patterns.

Do not standardize colours across games. Components consume the relevant game theme tokens.

Games retain control over:

- which gameplay controls are necessary;
- their content;
- their arrangement and quantity;
- their gameplay functionality;
- appropriate use of supported component variants.

Games do not have to include controls they do not need.

Phase 4 adds the standard gameplay header and page shell to this shared
surface. The game name is the primary heading; the secondary line carries the
mode, difficulty, pack/level and applicable board metadata. A compact timer and
an optional score sit right-aligned and appear only when applicable. The
header is rendered by the shared component inside the isolated runtime, not by
the platform: the runtime already owns the live timer and score, so this avoids
continuous runtime protocol traffic. The page shell provides safe inner
spacing from the cartridge viewport and consistent spacing before the
game-owned layout. Games retain their board rendering, control arrangement and
appropriate sizing. Games with multi-tiered/phased strategic hints bottom-align
their board and controls inside the gameplay area on stacked/portrait and short
landscape layouts instead of vertically centring them, so the playable area above
the board has the maximum room for the platform-owned hint panel overlay. On
wider desktop side-by-side layouts the board and controls float vertically
centred; the hint panel remains above the playable content and still fits in the
space above the board (Sudoku and Nonograms use this default; see section 3.15).

Gameplay controls map to shared variants: filled primary inputs, outlined
secondary actions, and outlined toggles with the shared active state. Equivalent
actions use consistent terminology, for example Undo rather than Undo move. Do
not add dedicated statistics cards or redundant progress indicators by default;
preserve genuinely necessary game-specific information. Do not impose
conventional buttons on game mechanics that do not require them.

C. **Game-owned interactive elements**

Game-specific interactive elements are not automatically conventional UI controls. Examples:

- Sudoku cells;
- Nonogram grid cells;
- Minesweeper tiles;
- 2048 tiles;
- Sokoban board elements;
- interactive arcade characters or gameplay objects.

These remain game-owned and do not have to use shared button components merely because they receive input.

Technical boundaries:

- Shared components are imported from a platform-independent, game-agnostic package and execute inside the isolated game runtime.
- They must not import platform application internals, access platform state or depend on individual game implementations.
- Platform document CSS must not reach into game documents.
- Game-theme tokens are supplied from the manifest; colours are not standardized across games.
- The platform top bar and game conventional controls should use the same design-system tokens/primitives so their appearance remains consistent; the top bar remains platform-owned.
- Shared components use platform-owned standard labels and localization; game-specific content stays game-owned.

Versioning and packaging:

- New game packages use the current approved shared design system. Because the runtime is self-contained, the shared package is compiled/bundled into the game runtime build.
- Games may not fork, vendor or deliberately retain outdated shared component implementations.
- Previously downloaded runtime packages may retain older shared components and remain playable.
- Temporary visual differences across application or game packages are acceptable.
- Do not require a game download solely because shared button styling changed.
- Do not enforce exact visual-version equality as a condition of offline play.
- Runtime contract compatibility, save compatibility and application/asset compatibility are separate concerns. Genuine runtime incompatibility is handled through the existing application and asset-update architecture.
- Do not introduce a separate design-system version-management framework unless a demonstrated technical requirement makes it necessary.
- All newly built games use the current design system; older compatible packages may retain older visuals.
- Reuse existing styling/component infrastructure. Do not build an extensive design system in anticipation of hypothetical games.
- If a future game needs a genuinely new conventional control or variant, review whether it belongs in the shared design system rather than duplicating it.

Automated enforcement and testing:

- Check dependency boundaries and shared-package usage.
- Use component/integration tests for shared primitives.
- Use targeted visual regression and conformance checks for shared controls and states.
- Check that runtime gameplay pages render the shared gameplay header and page
  shell, and cover header content, absent-information behavior, control variants
  and viewport clipping in browser checks.
- Do not claim that browser isolation or import checks guarantee visual design consistency.

### 3.15 Hints

Preserve distinct hint mechanics.

- Sudoku and Nonograms use strategic/explanatory multi-stage hints. They share the game-placed strategic trigger and the platform-owned strategic hint panel.
- Preserve existing differences in hint calculation, cooldown policy, stage progression restrictions, board highlighting, hint penalties and attempt/leaderboard accounting.
- Zip uses a next-step hint. Preserve that mechanic; use shared button/cooldown primitives where appropriate, not a strategic panel.
- Future games may have other hint patterns.
- Do not add hints to Sokoban, 2048 or Minesweeper.
- The strategic hint panel is platform-owned and rendered by Aviarium over its top bar and the runtime header; the Hint trigger stays game-placed inside the runtime. Runtimes must not render or style a panel, and the platform must not inspect cartridge DOM.

Shared presentation/interaction:

- the game-placed Hint button styling, iconography and states;
- standard labels;
- availability and disabled states;
- platform hint panel appearance, inline title/explanation, close and compact navigation;
- reveal interaction (revealed-stage revisiting and forward reveal); there is no apply action;
- dismissal, Escape and focus restoration;
- platform top-bar/header coverage and inertness;
- cooldown ring and closed-trigger fill visualization;
- hint count presentation where applicable;
- loading and unavailable-hint feedback;
- keyboard, touch, swipe and accessibility behavior;
- reader mode, reduced-motion, 200% text and responsive behavior.

Game-owned hint policy:

- hint content;
- hint calculation and solving algorithms;
- cooldown durations and enforcement;
- availability;
- number of stages;
- stage progression restrictions;
- board highlighting;
- hint penalties and accounting;
- hint identity, open/dismissed/revealed state and its persistence;
- gameplay changes caused by hints.

Pause suspends hint cooldowns; paused time must not consume cooldown duration. The game or a shared game-agnostic timing utility handles suspension. The platform only visualizes the cooldown from game snapshots (and unmounts the panel while paused/hidden); it does not implement or manage game-specific cooldowns.

Do not build a universal hint engine, arbitrary hint UI description language or shared solving framework.

Current strategic hint direction (platform-owned panel approved by the product
owner on 2026-12-26; interaction rules from the 2026-12-23/2026-12-24
simplification rounds):

- The strategic hint panel is platform-owned: Aviarium renders, positions, sizes
  and styles it as a non-modal overlay above the platform top bar and the
  runtime gameplay header, never as a drawer over the controls. The panel is
  mounted by the player shell outside the clipped runtime stage. The host
  measures the top bar top and computes the panel bottom from the game-reported
  `playAreaTop` minus an 8px gap; opening, closing and navigating must not move
  or resize the board or gameplay controls, and the panel must never cover the
  playable content. The board and controls stay interactive while covered
  platform chrome (top bar and affected notices) becomes inert/`aria-hidden`;
  the runtime header remains inert/`aria-hidden`/visibility-hidden. Pause,
  Reset, Share and the result state hide the panel; resume remounts and
  refocuses it. Focus moves to the panel on open and returns to the gameplay
  document/trigger on ordinary close. Close and Escape dismiss only the panel,
  from either the platform panel or gameplay focus. The panel content scrolls
  inside on short, reader or 200%-text viewports; when the available slot is
  too short for close, copy and navigation to coexist (for example phone
  landscape at 200% text), the whole panel scrolls so close stays upper-right
  and navigation remains a full-size target below the copy.
- The panel has one container: a compact title/explanation flow where the
  technique title is inline bold, followed by ` – ` and the explanation in
  normal weight, with a close control fixed in the upper-right; and a compact
  bottom navigation row with previous/next arrows and centred stage indicators.
  There is no panel lightbulb (the trigger keeps it). Navigation arrows have no
  separate button backgrounds or borders. An arrow with no corresponding
  previous/next stage is hidden without shifting the dots or the other slot.
  The forward arrow carries the circular cooldown indicator with no numeric
  countdown; the platform interpolates its ring and accessible label locally
  from the game's snapshot and stops while the panel is hidden. Simple
  horizontal swipes, previous and
  keyboard left/right revisit revealed stages only; the forward control is the
  only progression action and only when the game's cooldown permits. There is
  no carousel, neighbouring-card preview, padlock, swipe resistance/bounce,
  nested card or drag handle. Stage changes may use subtle content motion.
  Hints never include an action button that applies the deduction or solves the
  cell; the player makes the move themselves. The former optional final action
  was removed by owner instruction on 2026-12-24. While a hint is open, player
  moves (correct, incorrect, unrelated, notes or undo/redo) never close, replace
  or change it; its original deduction, stage, progression, content and
  highlights are preserved. Pressing Hint while open only highlights the panel,
  and moves never start or reset the cooldown. Close/Escape dismiss the panel
  without evaluating or charging it and without correctness feedback; the
  previous deduction stays stored. On the next Hint press the game evaluates it
  against the current board: still relevant (including partially applied)
  reopens it immediately at the previous stage for free; fully applied or no
  longer relevant clears it and requests a new hint, respecting any remaining
  cooldown. Reset and puzzle completion (including Auto Solve) clear the hint.
  Games own this validity/resolution; there is no universal hint-resolution
  engine. Conflict/no-hint/unsolvable messages are not deductions: they are not
  persisted, charged or cooled down, but while open they also stay unchanged
  under moves until closed.
- The game owns strategy content, solving, identity, validity, highlight
  targeting, stage counts, configured cooldown durations/policy and accounting.
  It also owns persistence of the hint state in its attempt save: original
  identity, revealed and viewed stages, open/dismissed panel, remaining cooldown
  and usage. Restore preserves that state regardless of later board changes;
  relevance is evaluated only when the player presses Hint again. Historical
  saves without hint state restore no invented hint. The platform's
  existing save/restore/sync infrastructure stores the game-owned data; there is
  no separate hint store. Panel presentation and interaction travel over runtime
  protocol v3 (`hint` snapshots and `hintAction` intents), approved on
  2026-12-26; cached contract-2 packages keep their embedded panel and protocol
  2. See
  [the decision record](cartridge-contract-proposal-platform-hint-panel.md).
- The Hint button opens a new hint when available, reopens a dismissed
  unresolved hint at its viewed stage even during cooldown, and never advances
  progression. While the panel is visible, pressing Hint always draws attention
  to it with the subtle background glow, regardless of whether the next stage
  is cooling; it never shakes while open. While closed, the remaining cooldown
  is shown directly on the Hint button as the Zip-style gradual bottom fill,
  without numeric text or dimension changes. With no unresolved hint, a
  cooldown request gives short shake feedback. The active visual state remains
  while the panel is visible. For Sudoku, each newly revealed stage counts as
  one hint use and starts its own game-configured cooldown; Nonograms keeps its
  one-per-request policy below. Manual package and attempt-save navigation must
  not bypass the cooldown or create a new hint.
- Cooldown timing is pause-aware and continues after a suggested move. It is not
  restarted by applying a move, dismissal, reopening, navigation, swiping, time
  passing or unrelated moves. A hint and its progression persist until Reset,
  completion or a later Hint evaluation replaces it. Hint content and staged
  state remain available across app restart when the game has saved them under
  this round's persistence rules.
- Hint targets use a subtle contrasting cell background and a solid outline at
  the cell perimeter. They must not draw dashed lines through candidate
  positions. Auto notes and manually entered notes stay legible above the
  highlight; candidate emphasis is appropriate where a deduction eliminates a
  specific candidate. Ordinary selection, matching digits, conflicts and hint
  targets remain distinguishable.
- The platform panel owns presentation, navigation, stage motion, cooldown
  visualization and accessibility; the shared design-system trigger owns the
  game-placed Hint button and its feedback. The game owns solving, content,
  highlighting, validation, stage counts, revealed/viewed/open state, cooldown
  policy, accounting and persistence in its own attempt save. This is the
  approved direction after the carousel prototype was rejected and removed, and
  after the panel moved to platform ownership on 2026-12-26.
- Phase 4 applied the simplified shared trigger/panel to Sudoku only. At that
  point Zip's simpler next-step hint and Nonograms' existing hint presentation
  remained unchanged; Phase 5 then applied the shared trigger/panel to
  Nonograms. Those panels were rendered inside the runtime and replaced the
  runtime header; the 2026-12-26 platform-owned panel supersedes that
  presentation for both games while keeping their game policy.
- Nonograms keeps its historical hint policy: `hintsUsed` increments once per
  newly requested hint, not once per revealed stage; every newly revealed stage
  starts its own eight-second cooldown (each stage reset), pause freezes the
  cooldown and the remaining time resumes in the same attempt, and the original
  hint, revealed/viewed stages, open/dismissed panel, usage and remaining
  cooldown are persisted in Nonograms' game-owned attempt save. Restore preserves
  the original state regardless of later board changes; relevance is evaluated
  only at the next Hint press. Conflict and no-hint messages stay ephemeral (not
  persisted, and while open they remain unchanged under moves until closed), and
  historical saves without hint state restore no hint. Nonograms' technique
  titles, explanations and stage/conflict/no-hint copy live in its game locales;
  the platform panel and shared trigger contain no Nonogram solving logic. Hint
  accounting remains game-owned policy rather than a platform rule; the
  platform panel's presentation applies, but the per-stage accounting direction
  described above remains Sudoku's implementation.

### 3.16 Seed sharing and Play Seed

User-facing seed sharing and Play Seed are optional capabilities, independent of internal deterministic seed generation.

- The platform owns the Share control and seed-sharing sheet.
- The game supplies the necessary seed information through the approved contract.
- The platform must not import or execute game-specific seed-generation or encoding logic.
- The game remains responsible for producing and interpreting its seed information.
- Preserve offline seed sharing and Play Seed functionality for games that support it.
- Seed sharing and Play Seed are separate optional capabilities.
- Play Seed presents a single raw-code intake, validates the code through the
  cartridge, and starts only after explicit Start. It does not edit generation
  parameters or gameplay preferences. The receiver's own gameplay settings are
  captured for a new attempt; historical options in a shared seed code do not
  make the receiver adopt the sender's preferences. Puzzle identity continues
  to be game, seed, generator version, variant/board size, difficulty and the
  other generation parameters represented by the existing seed format. The
  format is not redesigned.
- Do not infer user-facing seed capabilities from internal generation support.

Future deep linking:

- Direct links may be a future enhancement.
- Do not implement deep-link infrastructure now.
- Keep share data straightforward enough for Aviarium to construct links later without games implementing platform navigation/URL handling.

2048 exception:

- Remove all user-facing seed-sharing functionality from 2048, including:
  - Share in the gameplay top bar;
  - the seed-sharing sheet;
  - Play Seed;
  - seed-code display and copy actions;
  - seed-based exact-board replay from leaderboards;
  - guide references to these features.
- Preserve internal deterministic generation, deterministic behaviour, historical saves, Challenges, testing and result validation.
- Do not remove 2048’s game definition or internal seed machinery.
- Update the 2048 guide, documentation and tests.

Platform modal rule (2026-12-23): Share and Reset use the platform's shared
modal infrastructure. The native modal dialog supplies a full-viewport top-layer
backdrop, makes the gameplay top bar, header, board and controls inert, and
contains focus. Escape/cancel and the close actions restore focus only after
the modal has closed. Do not implement this backdrop or focus management inside
a cartridge.

### 3.16.1 Personal gameplay settings, Play Seed, guides and menu presentation

- Games declare personal gameplay settings through the approved data-only
  `options.playOptions` manifest field. Aviarium owns the per-game **Game
  settings** surface, its controls and layout, per-player/per-game persistence,
  and the capture of current settings into new attempts. Platform
  infrastructure must not contain game-id settings branches. Sokoban currently
  declares no personal gameplay settings; none are invented.
- Settings are persisted in the platform-owned `gameSettings` preference
  namespace. Legacy flat game preference keys remain readable as a fallback.
  The `gameSettings` object is platform storage and is filtered out of the
  runtime handshake; the runtime receives only the applicable flat values
  merged for the attempt. Capturing a new attempt uses the receiver's current
  settings. Existing attempts keep the play options in their save. A historical
  attempt without captured play options falls back to the player's current
  values. Mandatory pack and Challenge rules still override captured values
  and are not overwritten by the settings surface.
- Quick Play is primarily variant/difficulty generation. Personal gameplay
  switches are no longer rendered there or in Play Seed. Play Seed takes only
  a raw seed code: the platform debounces input, remounts preparation for each
  request, lets the cartridge validate and prepare the code, and shows only
  cartridge-supplied game/variant/difficulty information. Sender gameplay
  options in a shared code are ignored; the receiver's preferences are used.
  No attempt exists until Start. The previous repeated Load-seed stall was
  caused by resetting parent state while an already-handled preparer stayed
  mounted; removing that control and keying preparation by request fixes it.
  Preparation is bounded and reports invalid, unavailable, invalid-level and
  timeout failures with Retry. The platform does not edit board-generation
  parameters or send stale preparation results over newer input.
- Isolated guide examples must adapt to translated and enlarged content.
  The platform host sizes the demo iframe to the isolated document's natural
  height and the example wrapper must not impose a fixed height, clip content
  or create a nested scroll. The main guide page scrolls normally. The sizing
  hook is platform-host-internal and is not a game-facing runtime protocol
  addition.
- Game-menu actions use the shared platform-owned icon mapping. The Game
  settings destination is platform-owned and is not added to the game's manifest
  menu-action vocabulary. Existing manifest menu actions retain their
  vocabulary and icons.
- Decorative game-menu title and mascot artwork may visually overlap Back, but
  the Back button retains pointer/touch priority for its complete hit area.
  The shared menu layout excludes decorative layers from hit testing and keeps
  Back above them; keyboard access is unchanged. Do not add game-specific
  positioning or z-index workarounds.
- Quick Play choices may declare optional per-choice `requires` dependencies on
  other generation fields and values. The product owner approved this optional
  manifest extension on 2026-12-22. The platform filters choices and resolves
  stale or invalidated selections to the nearest valid lower choice/default;
  the game remains authoritative and runtime/server validation is unchanged.
  Validation rejects self, unknown, invalid, circular and unsatisfiable
  dependencies and inconsistent defaults. Existing games without dependencies
  are unchanged; at the time of that extension the other four games were not
  modified. The decision record is
  [the Quick Play dependency record](cartridge-contract-proposal-quick-play-dependencies.md).
  Runtime protocol, save format, seed format and executable game contract were
  not changed.
- The product owner separately approved two further optional, data-only Quick
  Play manifest extensions on 2026-12-23 for Phase 5, limited exclusively to
  these two extensions (decision record:
  [beta and conditional Quick Play](cartridge-contract-proposal-beta-and-conditional-quick-play.md)).
  First, a Quick Play choice may declare `beta: true` and a stable game may
  declare built-in beta packs in `betaPacks`; both use the existing **Show beta
  games** preference and its test-environment default. The platform omits beta
  choices when it is off, resolves stale beta selections to valid non-beta
  choices and hides beta packs; it persists no hidden-field choice. This
  replaces the browser-only `packIsBeta` hook and does not change a game's
  `beta` status, saved attempts, shared seed codes, historical results or
  leaderboard visibility. Second, a Quick Play field may reuse the approved
  `requires` declaration shape at field level for conditional visibility. An
  inactive field is hidden and omitted from generation input; its defaults and
  remembered values are ignored; a multi-choice field filtered to one offerable
  choice, or with none, is hidden; defaults must be satisfiable with beta on and
  off. There are no expressions or separate condition system. Nonograms uses
  the first for its beta Color choice and Painted Aviary pack, and the second to
  offer Grid size only under Color (Classic keeps difficulty-owned size; Color
  keeps the v1 generator). The 2026-12-22 per-choice `requires` semantics are
  unchanged; no runtime protocol, save format, seed format or executable game
  contract changed.

### 3.17 Saves, results and leaderboard integrity

Preserve local-first saves, save formats, attempt identities, generator versions, rulesets and historical progress.

Games report state; Aviarium owns persistence, synchronization and lifecycle.

- Use regular checkpoints; do not rely only on a final save when leaving.
- Completion triggers the platform result sheet.
- Milestones remain distinct from completion.
- Preserve compact/expanded result-sheet states, final-board inspection, celebrations, navigation, leaderboard comparison and Back/Share availability.
- Games must not render their own completion screens or duplicate celebrations.
- On completion, gameplay controls remain rendered in their existing positions
  and dimensions and become inactive through real disabled semantics. The game
  does not remove the control region or switch the board layout when the result
  sheet appears; board/control positions stay stable for continuity. All
  gameplay interactions invalid after completion, including gameplay through
  retained controls, must be disabled. Applicable platform-owned Back and Share
  remain available. The shared design system owns the inactive control
  presentation; the platform result sheet owns the completion lifecycle. The
  platform must not inspect or manipulate cartridge DOM to achieve this.
- Server-side game definitions remain authoritative for ranking and result validation.
- Make retries idempotent; do not create duplicate completions or leaderboard entries.
- Test-generated results may rank in test environments.
- Keep Challenge restrictions, moderation and eligibility intact.
- Do not treat frontend isolation as anti-cheat.
- Starting a new game creates a new attempt; Reset preserves the current attempt.

### 3.18 Stable and beta compatibility

Preserve the existing beta/stable product model. Do not create a parallel release-status system.

Stable games:

- Backwards compatibility is required.
- Preserve applicable compatibility across historical saves, existing attempts, generator and ruleset versions, historical results, leaderboard records, Challenge data and supported older application/runtime versions.
- Stable games must not unnecessarily invalidate existing player progress when updated.
- Use existing versioning mechanisms wherever possible.
- Game-specific backwards compatibility is separate from platform contract compatibility.

Beta games:

- Beta games are explicitly experimental.
- Backwards compatibility of game-specific saves, generation, rulesets and historical results is not guaranteed during beta development.
- Preserve existing data where practical, but do not require the same guarantees.
- Beta status does not exempt a game from the approved platform–game contract, runtime isolation, dependency restrictions, platform ownership boundaries, shared design-system requirements, offline functionality, security requirements or applicable accessibility standards.
- A beta game may change gameplay and game-specific data formats more freely; it may not bypass the architecture.
- Future extensions to the platform–game contract require explicit product-owner approval regardless of game status.

Beta content within a stable game:

- A stable game may contain beta content without becoming a beta game. Beta
  Quick Play choices declare `beta: true` in the manifest and beta built-in
  packs are listed in the manifest's `betaPacks`; both are data-only
  declarations approved on 2026-12-23 and described in 3.16.1.
- The existing **Show beta games** preference gates that content. It controls
  what the platform offers and lists (beta choices and beta packs); it does not
  change the game's beta/stable status, delete or rewrite existing saves or
  shared seed codes, hide historical results or filter leaderboard boards,
  and it creates no second release-status system.
- Nonograms is the current example: it remains stable while its Color Quick
  Play variation and Painted Aviary pack are beta content. Do not mark the
  whole game beta to gate that content, and do not add a game-id branch.

Beta graduation:

- When a game graduates from beta to stable, all leaderboards belonging to that game are wiped.
- This is a game-scoped release operation. It must not affect other games’ leaderboards.
- Reuse the existing beta/stable lifecycle and leaderboard-reset mechanisms where applicable. Existing migrations are the pattern.
- Wipe the game's leaderboard submissions, including Challenge leaderboard standings belonging to that game, in the existing game-scoped manner.
- Do not expand the wipe into deleting unrelated saves, completions, published levels or other historical records.
- Ensure that beta-era results cannot enter stable leaderboards after the graduation wipe. This includes results completed during beta but synchronized after graduation, and results generated using an older beta cartridge that remains installed after graduation.
- Use existing game, attempt, generator, ruleset or release-version information wherever practical. Do not rely exclusively on the time a result reaches the server.
- Preserve the distinction between leaderboard eligibility and preserving a player's historical progress. Beta-era progress may remain as history while being ineligible for stable leaderboards.
- Do not create a parallel release-status or version-management framework.
- Do not change a game’s beta/stable status as part of this migration unless explicitly instructed.

### 3.19 Accessibility and player experience

Preserve desktop/mobile layouts, keyboard, touch/pointer, screen readers, focus management, reader/e-reader modes, reduced motion, Back/Escape navigation, result transitions, celebrations, settings, packs, seed sharing/review, guides, Daily Challenges, leaderboards and offline play.

Reader/e-reader support:

- Reader-mode support remains an optional game capability. Existing games that support it retain that support.
- Future games may declare reader-mode support where appropriate.
- Games requiring continuous motion, fast reactions or other unsuitable interactions are not required to support e-readers.
- General accessibility requirements remain applicable regardless of reader-mode capability.
- Aviarium owns reader-mode presentation on shared platform surfaces.
- Do not require every future game to support e-readers.
- BOOX opening Aviarium in Chrome instead of its installed PWA is an existing browser/PWA behaviour outside this migration.

Pay particular attention to:

- focus order between the platform top bar and the game document;
- keyboard shortcuts crossing the document boundary;
- top-bar controls while paused, completed or in review;
- platform confirmation dialogs suspending gameplay;
- platform pause overlay and automatic pause;
- hint cooldowns;
- guide demos;
- double scrollbars, layout shifts, focus traps and touch-target sizes;
- startup overhead.

Do not silently remove features or degrade accessibility. Removal of Studio, tags, live previews, Minesweeper Reset and 2048 user-facing seed features is explicitly approved.

### 3.20 Contract governance

The initial contract is authorized by this assignment and remains provisional during migration.

Do not freeze it before the isolation mechanism and all six games are verified. The following rules apply now, including while the contract is provisional:

- every addition, removal or semantic change to the platform–game contract requires explicit product-owner approval before implementation, including optional and backwards-compatible extensions;
- approval of a game migration, a new game, a phase or a PR does not implicitly authorize a contract change;
- present each proposed contract change separately and explain the requirement that cannot be met, why the existing contract is insufficient, the proposed change, its impact on existing games and backwards compatibility, and whether a simpler alternative exists;
- new capabilities are optional where possible and existing games remain compatible;
- never silently expand, bypass or circumvent the contract, and never add game-specific exceptions to generic platform infrastructure;
- implementation changes that preserve the existing contract do not require separate contract approval;
- contract changes are exceptional, not a routine part of developing or migrating games.

## 4. Capability baseline

Mandatory:

- Pause and Resume — every game.
- Test completion / Auto Solve — every game, test environments only.
- Save and Restore — every game, with game-owned format and checkpoint frequency.
- Completion reporting — every game.
- Active elapsed gameplay time — every game, recorded in the required attempt
  `elapsedMs` regardless of timer visibility or scoring use; see 3.11.
- Theme palette — every game.
- Shared conventional UI components — where applicable.
- Shared strategic hint interface — required where equivalent strategic hints are implemented.
- How to Play — every game; structured localized instructions and menu action, with written content renderable offline without the runtime. The manifest retains its legacy `guide` capability flag for runtime compatibility and must set it to true.

Optional:

- Reset — where legitimate mechanics justify it.
- Seed sharing — separate optional capability.
- Play Seed — separate optional capability.
- Hints — optional.
- Milestones — optional.
- Packs — optional.
- Interactive guide demonstrations — optional; the `guide-demo` mode, demo components and demo mappings are required only when demos are declared.
- Reader/e-reader support — optional; currently declared by all six.
- Leaderboards — capability-dependent.
- Daily Challenges — capability-dependent.

History and favorites are platform-owned. Input modes are metadata, not a runtime capability.

Target existing-game matrix:

| Game | Pause | Reset | Share | Play Seed | Test completion | Hints |
|---|---|---|---|---|---|---|
| Sudoku | Yes | Yes | Yes | Yes | Yes | Strategic |
| Nonograms | Yes | Yes | Yes | Yes | Yes | Strategic |
| Sokoban | Yes | Yes | Yes | Yes | Yes | None |
| Zip | Yes | Yes | Yes | Yes | Yes | Next step |
| Minesweeper | Yes | No | Yes | Yes | Yes | None |
| 2048 | Yes | No | No | No | Yes | None |

Do not add hints to games that currently lack them. Do not add features merely to make every game appear identical. Consistency means equivalent features behave and appear consistently, not that all games offer every feature.

## 5. Automated architectural enforcement

Enforce boundaries with existing tooling where practical.

Checks must detect:

- game-to-game, game-to-platform and platform-to-game implementation imports;
- game browser code or computation entering shared platform bundles;
- game CSS entering the platform document;
- executable game presentation or game-specific computation in shared platform surfaces;
- game runtimes outside allowed game-content surfaces;
- game runtimes loading same-host script URLs or worker URLs inside the opaque sandbox;
- hidden or inactive runtimes, while allowing an explicitly suspended active gameplay runtime;
- invalid manifests, presentation facts and protocol messages;
- unauthorized communication or mode operations;
- lifecycle leaks;
- demo/seed-review modes creating saves, completions, leaderboard entries or Challenge claims;
- test completion being available or dispatched in production;
- test-generated results entering production data through an application-level path;
- game-specific branches in generic platform infrastructure;
- top-bar controls rendered outside the platform or modified by games;
- unapproved custom toolbar APIs;
- shared design-system dependencies that expose platform internals or game code;
- game-specific copies of conventional shared components;
- game-specific solving algorithms or content in the platform hint panel or shared design-system package;
- Reset being offered by Minesweeper or 2048;
- user-facing seed sharing/Play Seed on 2048;
- Pause/Reset/Auto Solve remaining actionable after completion;
- Reset or Auto Solve remaining actionable while paused;
- Pause failing to stop active time or hint cooldowns;
- Pause overlay leaving gameplay information exposed;
- game pause screens duplicating platform pause;
- Auto Solve not available in test environments for compliant games;
- beta-era results—whether synchronized later or generated from an older installed beta cartridge—repopulating stable leaderboards.

Dependency checks must include indirect imports and re-exports. Shared packages must not become routes to internals.

Create a deliberately misbehaving test runtime that attempts to modify platform DOM/styles, access storage, navigate the parent, open popups, access another game, send unauthorized messages, create demo saves/results, alter test environment state, submit invalid/duplicate results, fetch platform APIs, navigate itself to platform endpoints and communicate after teardown. Verify that the runtime cannot obtain unauthorized access to protected platform data, cannot perform unauthorized platform actions and cannot gain authenticated platform API access; verify that script-initiated network attempts are restricted and that any permitted self-navigation cannot carry session credentials or read platform content. Document browser-level limitations rather than expecting the sandbox to block every navigation.

Verify:

- platform code cannot access game document internals;
- game CSS/JS does not enter platform documents;
- inactive game documents are destroyed;
- paused gameplay runtimes remain suspended and cannot progress hidden;
- messages cannot cross runtimes;
- the platform-supplied runtime works from cached resources while offline;
- a compliant test game can be added without generic platform implementation changes;
- removal does not break unrelated games;
- shared layouts remain consistent;
- the platform top bar works with keyboard, touch and screen readers;
- test completion works only in test environments;
- test-generated results rank in test environments but cannot enter correctly configured production data;
- reset semantics and negative cases are correct;
- strategic hints use the platform-owned panel presentation and shared trigger without sharing game logic;
- shared design-system import boundaries hold;
- stable-game compatibility and beta-graduation wipe behavior are preserved;
- the platform's service worker does not need to control the opaque runtime;
- runtime navigation and resource requests cannot obtain unauthorized access to protected platform data, perform unauthorized platform actions or gain authenticated access to platform APIs;
- script-initiated network restrictions remain enforced;
- existing authentication, authorization, session-cookie security and CSRF protections remain intact;
- the documented browser self-navigation limitation is accurately recorded.

Use existing test tooling. Architecture checks and visual/conformance checks must run in CI.

Isolation and dependency checks do not prove pause suspension, visual consistency or complete network isolation. Use component/integration tests and targeted visual regression. Be explicit about what is technically enforced versus visually reviewed or contract-tested.

Do not weaken or disable tests for unrelated work. Temporary exceptions must be explicit, narrow and removed in the final phase.

## 6. Migration phases

### Phase 0 — Feasibility preflight (completed)

The Phase 0 standalone prototype established:

- platform-supplied opaque runtime initialization from cached resources works;
- the parent service worker is not required to control the runtime;
- workers can run via Blob URLs;
- dynamic module imports work from Blob URLs when the platform supplies code;
- isolated document, CSS, assets, messages, state through the platform, teardown/reinitialisation, two independent runtimes, network restrictions and offline close/reopen worked in desktop Chromium, Firefox and WebKit;
- direct same-host iframe loading with the parent service worker did not work for workers/offline;
- installed-PWA and real iOS/Android/BOOX verification remains outstanding.

Do not repeat Phase 0 as part of production work. Phase 2 must validate the mechanism integrated with Aviarium's actual production build, service worker and package pipeline.

### Phase 1 — Baseline and data contracts

Inspect the repository and map all game–platform dependencies.

Inventory across all six games:

- shared surfaces and game-provided data;
- Library/Library Hero, Continue, History;
- menus and options;
- guides and interactive examples;
- seed review, generation and user-facing seed surfaces;
- pack presentation/navigation;
- leaderboard annotations and exact-board replay;
- result details and Continue labels;
- all gameplay controls and hint implementations;
- test completion implementations and test environment behavior;
- keyboard shortcuts for platform controls;
- themes, artwork, translations and dead/unused controls;
- capability declarations, including e-reader/packs/guides/history;
- runtime packaging and code-splitting needs;
- current browser/device support and testing expectations.

Also inspect and record:

- current test/production deployment separation and test account/cookie mechanism;
- how the client obtains and persists test-environment identity offline;
- current test completion and auto-solve behavior;
- current 2048 seed-sharing and Play Seed dependencies;
- existing beta graduation migrations and offline queued results behavior;
- stable-game generator/ruleset/save compatibility mechanisms.

Implement the provisional data-only foundation:

- build-time manifests and generated registration;
- metadata, artwork, theme tokens, capabilities, options and menu actions;
- game-owned localization resources;
- structured guide content and demo references;
- presentation-fact schema and persistence;
- runtime-mode and standard-control capability declarations;
- server/browser registry extraction where practical;
- validation for duplicates, missing assets, invalid manifests and incompatible versions;
- package metadata sufficient to initialize the platform-supplied runtime and deliver its declared resources.

Keep the existing player integration behind adapters. Do not build the real runtime host, top bar or migrate players.

Add contract and dependency tests. Update docs; mark the contract provisional. Do not introduce database identification systems or deployment-verification infrastructure for test environments.

Stop and report.

### Phase 2 — Isolated runtime host and gameplay-shell proof

Implement the shared platform-supplied runtime host and protocol using one representative game adapter and focused fixtures. Integrate with the actual Aviarium application service worker and production build.

Prove:

- opaque-origin isolation and per-instance isolation;
- package verification and safe activation of cached resources;
- runtime initialization from platform-supplied resources;
- self-contained module execution and worker creation from Blob URLs;
- asset delivery through the declared resource mechanism;
- CSP and network restrictions;
- platform top bar and fixed control set;
- Pause/Resume and platform-owned pause presentation;
- automatic visibility/background pause;
- platform dialog/overlay suspension that hides gameplay information;
- Reset confirmation and same-attempt reset capability;
- test completion and Auto Solve in test environments;
- production non-exposure of test completion;
- offline test-environment identity and queue behavior;
- share payload supplied through the contract;
- the shared design-system package bundled into the runtime, including theme tokens, labels and reader/reduced-motion behavior;
- keyboard shortcut forwarding for platform controls;
- service-worker caching of shell/package resources;
- offline close/reopen;
- lifecycle teardown and stale-message rejection.

Create the deliberately misbehaving runtime and enforcement tests. Run production offline verification using Aviarium's actual production build and service worker.

Mandatory Phase 2 real-device acceptance gate:

- Android installed PWA.
- iOS installed PWA.
- Preserve the existing BOOX and other documented compatibility expectations.
- Verify the full installed-PWA sequence: install and launch Aviarium; download a game cartridge; save progress; completely close the application; disable network access; reopen the installed PWA; launch the downloaded cartridge offline; execute representative worker-backed functionality; restore saved progress; leave and reopen the game; restore connectivity and synchronize successfully.
- Assess startup time, memory usage and package size for the full representative production game against the existing implementation; record the baseline for later game phases.
- Verify Aviarium's actual production build, service worker, cache and package update pipeline. The standalone Phase 0 prototype is not sufficient evidence.
- Desktop WebKit, mobile emulation and browser-level offline simulation do not substitute for actual installed-PWA verification.

If the required devices are unavailable, provide the product owner with an appropriate test build and a concise manual verification checklist following the repository's deployment and approval rules. Do not treat the gate as passed and do not proceed to Phase 3.

Owner decision for the Phase 2 gate: BOOX is deferred for now; the Android and
iOS installed-PWA gate has been owner-confirmed. The owner approved Phase 2 on
2026-12-18. Phase 3 has not begun and requires explicit owner authorization.

Do not migrate all six games. Stop, report and wait. Phase 3 requires the real-device gate to pass and explicit product-owner approval of Phase 2.

### Phase 3 — Sokoban migration

Precondition: the Phase 2 real-device acceptance gate has passed and the product owner has explicitly approved Phase 2.

Migrate Sokoban completely.

Verify gameplay, controls, saves, resume, menus/options, Continue artwork, presentation facts, theme data, guides/demos, localization, result sheet, leaderboards, applicable Challenges, offline play, navigation, accessibility, teardown/isolation, Pause/Resume (new requirement), test completion (new requirement), Reset, Share, keyboard shortcut forwarding and shared UI usage.

Remove legacy browser presentation integration. Preserve trusted server validation. Do not add game-specific platform exceptions.

Before continuing, provide a concise product-owner play-testing checklist for Sokoban and wait for approval. Stop and report.

### Phase 4 — Sudoku migration

Migrate Sudoku completely.

Verify gameplay, workers, online/offline generation, packs, historical saves, seed sharing/review, guide content/demos, localization, reader mode, accessibility, results, leaderboards, Challenges, offline play, isolation/teardown, Pause/Resume, test completion, Reset, Share, keyboard shortcuts and shared strategic hint components.

Remove legacy browser presentation integration. Update the provisional contract only where necessary; verify Sokoban compatibility. Provide a play-testing checklist and wait for approval. Stop and report.

### Phase 5 — Nonograms migration (merged through PR #110)

Migrate Nonograms completely.

Verify gameplay, Pause/Resume, test completion, Reset, Share, shared strategic hints, packs, guide demos, localization, result/leaderboard/Challenge behavior, offline play and teardown.

Remove legacy browser presentation integration. Provide a play-testing checklist and wait for approval. Stop and report.

Status: Phase 5 (Nonograms) was approved by the product owner and merged into
`main` through PR #110 on 2026-12-26. The implementation followed the 2026-12-23
authorizations: the two approved optional manifest extensions (beta declarations
and conditional Quick Play fields, limited to those extensions) and the
migration of Nonograms, including the shared strategic hint panel, the shared
gameplay header/page shell, shared control variants, game-owned settings and
save/hint state, built-in packs, seeds/share, presentation facts,
service-worker legacy cache migration and removal of the legacy browser surface.
The shared hint panel it introduced was later superseded for Sudoku and
Nonograms by the separately approved platform-owned panel (section 3.15); that
is not a Phase 7 step. The historical implementation and verification records
remain
[the Phase 5 report](cartridge-phase-5-report.md) and
[the Phase 5 verification](cartridge-phase-5-verification.md).

### Phase 6 — 2048 migration (approved and merged into main through PR #111)

Migrate 2048 completely.

Verify gameplay, Pause/Resume (new), test completion (new), no Reset, no Share, no Play Seed, no Hints, leaderboard score/time behavior and milestone flow, internal deterministic generation and seeds, historical saves, guide accuracy, and removal of all user-facing seed-code surfaces including any seed-based exact-board replay.

Preserve internal seed data, Challenge mechanics, result validation and testing support. Provide a play-testing checklist and wait for approval. Stop and report.

Status: Phase 6 (2048) was approved by the product owner and merged into `main`
through PR #111 on 2026-12-27. Phase 7 (Zip) was approved and merged through PR
#115 on 2026-12-27. Phase 8 (Minesweeper) is implemented locally on branch
`agent/cartridge-phase8` and awaits product-owner preview, review and approval.
The migration completes 2048's runtime package, Pause/Resume,
test-environment Auto Solve, milestone and game-over flows, score and time
boards, Daily Challenges, historical saves, offline package restore, guide and
documentation updates, the current-release light and dark game surfaces, removal
of the 2048 History destination, and removal of the legacy browser integration
and all user-facing seed-code surfaces, including exact-board replay. At Phase 6
approval it followed the existing v2 contract with no platform–game contract
change; the separate platform hint panel change advances the runtime
contract/protocol to v3 and rebuilds the 2048 package under it without changing
2048's behaviour, saves or seeds. The platform changes required to enforce
manifest seed-sharing, derive runtime History support from the manifest menu
action and deliver challenge seeds are recorded in
[the Phase 6 report](cartridge-phase-6-report.md). The implementation and
verification records are
[the Phase 6 report](cartridge-phase-6-report.md) and
[the Phase 6 verification](cartridge-phase-6-verification.md).

### Phase 7 — Zip migration (approved and merged into main through PR #115)

Migrate Zip completely.

Verify gameplay, Pause/Resume (new), test completion (including actual completion), Reset, Share, next-step hint, pointer/drag behavior, leaderboards, Challenges, offline play and teardown.

Remove legacy browser presentation integration. Provide a play-testing checklist and wait for approval. Stop and report.

Status: Phase 7 (Zip) was approved by the product owner and merged into `main`
through PR #115 on 2026-12-27.
The implementation migrates Zip's gameplay, board, next-step hint, guide
demonstrations, seed preparation and settings into `packages/game-zip/runtime/`,
uses the platform gameplay shell for Pause/Resume, Reset confirmation, Share,
test-environment Auto Solve, the result sheet and offline package restore,
preserves the measured tiers, save/rules/generator compatibility, historical
saves, seed codes, leaderboard boards and Daily Challenges, and removes Zip's
legacy browser files and its cache-floor branch in the shared seed pool. Quick
Play prefers the generic platform rated seed pool and falls back to a bundled
curated tier board; leaderboard rows render hints used through the declared
presentation fact. No platform–game contract change was made. The implementation
and verification records are
[the Phase 7 report](cartridge-phase-7-report.md) and
[the Phase 7 verification](cartridge-phase-7-verification.md).

### Phase 8 — Minesweeper migration (implemented locally; awaiting product-owner approval)

Migrate Minesweeper completely.

Verify gameplay, Pause/Resume, test completion, Share, removal of Reset without a replacement, leaderboards, Challenges, offline play and teardown.

Remove legacy browser presentation integration. Provide a play-testing checklist and wait for approval. Stop and report.

Status: Phase 8 (Minesweeper) was authorized by the product owner on 2026-12-27
and is implemented locally on branch `agent/cartridge-phase8`, based on `main`
at `505e99d`; it awaits product-owner preview, review and approval and is not
pushed or merged. The migration completes Minesweeper's runtime package,
Pause/Resume, test-environment Auto Solve, Share, removal of Reset without a
replacement, leaderboard and presentation-fact behavior, Daily Challenges,
historical saves, offline package restore, guide and documentation updates, and
removal of the legacy browser player, guide demo, CSS, adapter and browser
registry entries. Quick Play and Play Seed keep using the shared rated seed pool
through the generic runtime platform metadata and helpers; no platform–game
contract change was made. The implementation and verification records are
[the Phase 8 report](cartridge-phase-8-report.md) and
[the Phase 8 verification](cartridge-phase-8-verification.md).

### Phase 9 — Cleanup and final enforcement

Remove:

- legacy browser adapters and executable presentation registry;
- per-game top bars and redundant controls;
- obsolete platform attempt-deleting Reset behavior;
- unreachable Settings and unused Finish controls;
- duplicate game-specific hint drawers replaced by the shared trigger and the platform-owned hint panel (NonogramHintDrawer was removed with Nonograms' Phase 5 migration);
- old game-specific pause panels and nav controls;
- platform game CSS and other obsolete integration;
- temporary migration exceptions;
- dead code and obsolete docs.

Finalize top-bar, pause, reset, test-environment, shared-design-system, hint and localisation enforcement. Verify all six games use the common architecture.

Update agent instructions, architecture docs, game contract, new-game rules, design docs and baseline contract. Run final verification and report.

## 7. Per-phase working rules

- Inspect first; establish a baseline.
- Make only the phase’s changes; preserve unrelated changes.
- Add or update tests alongside architectural changes.
- Do not weaken tests or requirements to pass.
- Reuse existing infrastructure.
- Follow `AGENTS.md` for branch, PR and approval rules; do not assume exceptions.
- Product-owner approval is required before pushing/opening/updating/merging PRs or publishing, and after each game migration.
- Phase 2 cannot be approved until the Android and iOS installed-PWA acceptance checks pass; Phase 3 must not begin without that approval.
- Each game migration requires automated verification plus a concise product-owner play-testing checklist.
- Manual play-testing must not substitute for automated architectural, integration, save-compatibility or offline verification.
- Do not continue to the next game or phase without explicit approval.
- Do not push, open or update PRs, merge or publish without approval.
- Do not change game beta/stable status as part of migration unless explicitly instructed.

Run relevant existing verification, including:

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run changelog:check` when relevant
- `npm run test:browser` for application changes

Report unavailable commands, failures, environmental limitations and unverified functionality. Do not claim success from a build or visual inspection alone.

## 8. Final definition of done

The migration is complete when:

- all six games use the same enforced platform-supplied isolation mechanism and contract;
- no browser-side game code executes outside the isolated runtime;
- no game can manipulate Aviarium or another game; Aviarium cannot inspect game internals;
- no game depends on another game;
- runtime navigation and resource requests cannot obtain unauthorized access to protected platform data, perform unauthorized platform actions or gain authenticated access to platform APIs;
- script-initiated network restrictions remain enforced and existing authentication, session-cookie and CSRF protections remain intact;
- shared surfaces are platform-rendered from validated data;
- the platform owns the gameplay top bar and standard controls;
- top-bar order, ownership and context rules are enforced;
- Leaderboard navigation, unreachable Settings and Finish are absent from the gameplay top bar;
- Pause/Resume is mandatory and implemented by every game;
- platform pause presentation hides gameplay and stops active time, hint cooldowns, timers and animations;
- paused runtimes are suspended, not inactive; inactive runtimes are destroyed;
- automatic pause behavior is consistent;
- Reset is implemented only by Sudoku, Nonograms, Sokoban and Zip, with same-attempt semantics and platform confirmation;
- Minesweeper has no Reset; 2048 has no Reset;
- test completion is mandatory for all games and works only in test environments;
- test-generated results can populate test leaderboards and Challenge standings;
- production does not expose or dispatch test completion;
- test-environment identity is retained offline and data stays associated with its originating environment;
- test and production data/origins are separate per deployment;
- the documented browser self-navigation limitation and the limits of browser-enforced isolation are accurately documented;
- 2048 has no user-facing seed sharing, seed-code surfaces or Play Seed, while internal seed generation remains;
- shared design-system components are used where applicable;
- old compatible game packages with older shared components can remain playable;
- no forced download is required solely for shared component styling;
- strategic hints use the platform-owned panel and shared trigger without shared solving logic;
- Zip retains its next-step hint; no hints are added to games lacking them;
- game-specific UI and board controls remain isolated and game-owned;
- stable-game compatibility guarantees are preserved;
- the Phase 2 Android and iOS installed-PWA acceptance gate passed using Aviarium's actual production build and service worker;
- startup time, memory usage and package size were assessed against the existing implementation;
- beta games remain architecturally compliant;
- beta graduation wipes only the game’s leaderboards and preserves unrelated saves/completions;
- beta-era results—whether queued/in-flight or generated from an older installed beta cartridge—cannot repopulate stable leaderboards;
- restart/attempt semantics remain intact;
- shared surfaces render without runtimes where required;
- downloadable assets remain offline where browsers permit;
- game-specific browser code/CSS is absent from shared platform bundles;
- no second browser execution architecture exists;
- existing saves, gameplay, leaderboards, Challenges and offline behaviour remain functional;
- accessibility, responsive behaviour and navigation remain functional;
- policy, retry, moderation and Challenge semantics are preserved;
- architectural violations fail automated tests;
- visual consistency has component/integration/visual checks, not merely isolation claims;
- obsolete mechanisms and temporary adapters are removed;
- documentation and permanent AI-agent instructions reflect the architecture;
- known verification gaps are disclosed;
- the product owner accepts the baseline contract.

## Current implementation baseline

Phases 1–7 are complete and merged. Phase 4 (Sudoku) was approved by the product owner on 2026-12-23 and merged into `main` through PR #108. Phase 5 (Nonograms) was approved and merged into `main` through PR #110 on 2026-12-26. Phase 6 (2048) was approved and merged into `main` through PR #111 on 2026-12-27. Phase 7 (Zip) was approved and merged into `main` through PR #115 on 2026-12-27. Separately, the product owner approved the platform-owned strategic hint panel on 2026-12-26; it was merged into `main` through PR #113. Phase 8 (Minesweeper) was authorized by the product owner on 2026-12-27 and is implemented locally on branch `agent/cartridge-phase8`; it awaits product-owner preview, review and approval. Stop and wait for explicit approval before publishing or starting a later phase.

Sokoban, Sudoku, Nonograms, 2048, Zip and Minesweeper have no browser game implementation: their gameplay, level preparation, guides and demos run in packaged runtime packages. Nonograms' legacy browser player, guide, hint drawer, CSS, messages, worker and adapter are removed. 2048's legacy browser player, guide, CSS and adapter, its user-facing seed-sharing and exact-board replay surfaces, and its History destination, are removed. Zip's legacy browser player, board, guide, client fallback, leaderboard tags, CSS and adapter are removed. Minesweeper's legacy browser player, guide demo, CSS, adapter and browser registry entries are removed. New games must use the approved runtime architecture and must not add legacy browser adapters; the remaining temporary legacy shells are scheduled for Phase 9 removal.

The separately approved mandatory How to Play contract change is implemented at manifest schema version 2: every game supplies required structured localized guide content and a menu action, written content renders offline without the runtime, and interactive examples remain optional. Two optional Quick Play extensions were approved by the product owner on 2026-12-23 for Phase 5, limited exclusively to beta declarations (`choices[].beta`, `betaPacks`) and conditional field visibility (`fields[].requires`); they are implemented and recorded in [the decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md). Manifest schema version 2 and package format 1 are unchanged. Runtime contract version 3 is current and the host supports contract and protocol versions [2, 3]: cached contract-2 packages keep their embedded hint panel and protocol 2, while contract-3 packages use the platform-owned panel and protocol 3. That runtime/presentation change is recorded in [the platform hint panel decision record](cartridge-contract-proposal-platform-hint-panel.md), with implementation notes in [the platform-owned strategic hint panel](platform-hint-panel.md).

Nonograms remains a stable game. Its Color Quick Play variation and Painted Aviary pack are beta content declared in the manifest and gated by the existing **Show beta games** preference; Classic is unaffected. Its hint presentation uses the platform-owned strategic hint panel and shared trigger while Nonograms keeps its own one-per-request hint accounting, eight-second per-stage cooldowns, per-stage resets, pause-aware cooldown and saved hint state. Its game save format (1/2), ruleset (1), seeds and generator versions (v1 Color/old Classic, v2 Classic) remain compatible; historical saves without hint state restore none.

Zip remains a stable game with its measured Easy–Genius tiers, save format 2,
ruleset 2, generator version 8 and seed codes unchanged. Its next-step hint uses
a game-owned seven-second cooldown that is pause-aware and saved through optional
timestamps; historical saves without them load. Quick Play uses the generic
platform seed pool with a curated-board fallback, and leaderboard rows annotate
hints used through the declared presentation fact.

Minesweeper remains a beta game with its save format 2, ruleset 1, generator
version 3, seed codes, first-click relocation and board presets unchanged.
Quick Play and Play Seed use the generic platform seed pool with a local
tier-matching fallback, Share uses an `AVS1.` code, and leaderboard rows render
the declared `Flags` completion fact. It has no Reset and keeps no hints.

The contract remains provisional until all six games are verified, as section 3.20 requires. Phase 6 (2048) and Phase 7 (Zip) are approved and merged; Phase 8 (Minesweeper) is authorized and implemented locally on branch `agent/cartridge-phase8`. The platform-owned hint panel change is a separate approved contract/presentation change, not a migration phase. Do not modify production application code past the current phase, change any game's beta/stable status, wipe any leaderboards, push, merge, publish or open a PR without explicit approval.
