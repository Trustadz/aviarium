# Phase 0 feasibility experiment report

Status: supporting technical evidence for the accepted Phase 0 architecture. The architecture and this direction have been accepted, subject to the mandatory Phase 2 real-device gate. This report is not proof that the production implementation works.

## Scope and method

This was a narrow, disposable experiment under `agent/cartridge-preflight`. It did not modify the production checkout, production data, production game integration or any repository documentation. It did not merge or publish anything.

The prototype is a standalone Vite production build with a minimal platform page, a minimal service worker, a test cartridge, a test worker, an asset, and a local static server. It is not the Aviarium application or Aviarium's production service worker. The experiment is evidence for the browser mechanism; integration with Aviarium's real build and service worker remains a Phase 2 obligation.

The local server sets a strict CSP on the direct cartridge document and on the platform-generated runtime, and exposes a small cookie-authenticated platform API for network/auth probing.

## Approaches tested

### 1. Direct same-host sandboxed iframe

The platform loaded a same-host `/cartridge.html` document in:

```html
<iframe sandbox="allow-scripts" src="/cartridge.html"></iframe>
```

The platform service worker cached the cartridge page and assets and handled the top-level platform shell.

Observed:

- JavaScript, CSS, parent-child messaging and asset loading worked.
- The game could attempt a same-host worker URL, but the browser threw `SecurityError: Failed to construct 'Worker': Script at '.../worker-....js' cannot be accessed from origin 'null'`.
- The sandboxed document had no usable `navigator.serviceWorker` API.
- The parent service worker did not serve the opaque sandboxed runtime offline. After a complete browser-profile close, server shutdown, and reopening, the platform shell loaded from the service worker but the direct cartridge did not execute or handshake. No cartridge request was served from the service worker.
- Platform DOM access was still blocked (`contentDocument` was null), and game-to-platform storage access was blocked. The failure was specifically worker loading and offline delivery.

This approach does not satisfy the worker or offline requirements.

### 2. Platform-supplied opaque runtime (retained mechanism)

The platform read the cached cartridge package and initialized an opaque-origin iframe itself. The prototype used an iframe with `sandbox="allow-scripts"` and a platform-generated document (`srcdoc`). The platform supplied:

- the game's HTML shell;
- its CSS;
- a self-contained ES module entry;
- the worker source;
- an asset as a data URL.

The platform generated a CSP with a script nonce for the inserted module, inline styles, data/Blob images, Blob workers and no connections, frames, objects, forms or base changes. The game created its worker from a Blob URL and resolved its image from the platform-supplied data URL. Messages used a MessageChannel with a per-instance identity.

This approach worked in all tested desktop engines and is the mechanism adopted by the updated architecture prompt.

### 3. Dedicated static origins

Not tested. The platform-supplied opaque runtime satisfied the requirements, so a per-origin or per-game service-worker/static-origin approach was not necessary for this experiment.

## Observed results

The detailed machine-readable results are in:

- `artifacts/verify-chromium.json`
- `artifacts/verify-firefox.json`
- `artifacts/verify-webkit.json`
- `artifacts/direct-verify-chromium.json`
- `artifacts/side-probe-chromium.log`

### Isolation

For the platform-supplied runtime:

- The platform could not access the runtime document: `iframe.contentDocument` was `null`.
- The game could not read the platform document, top document or platform storage.
- The game's own `localStorage`, `sessionStorage`, `document.cookie`, Cache Storage, service worker and IndexedDB access were denied by the sandbox.
- Two concurrently mounted runtime instances were independent: each had a separate MessageChannel, separate game-local state, and the platform could not inspect either document.
- Top-level navigation and popups from the game were blocked by the sandbox.
- Script-initiated `fetch` to the platform API and to an external URL was blocked by the CSP (`connect-src 'none'`).

### Workers, modules, CSS and assets

- The representative worker calculation completed (250,000 iterations, checksum 46916886).
- The worker was created from a Blob URL and ran in an opaque origin.
- A dynamic ES module import from a Blob URL also worked when the CSP allowed `blob:` in `script-src`.
- The main runtime module ran as an inline ES module under a nonce CSP.
- The CSS applied (body and heading colors matched the game stylesheet).
- A separate SVG asset was delivered by the platform as a data URL and loaded successfully.

Direct same-host worker URL loading failed, as described above. This means runtime code must be bundled self-contained, or additional module chunks must be delivered by the platform through a declared resource mechanism rather than loaded from a same-origin URL.

### State, lifecycle and messages

- Platform-to-game and game-to-platform messages worked.
- The game saved state through the platform; the state was retained in platform storage.
- Destroying and reinitializing the runtime preserved the saved state and produced a new instance identity.
- Messages on the old per-instance channel were not processed after teardown. The platform closes the channel and the iframe; the implementation also validates instance identity.
- The platform's state was not accessible to the game.
- `MessagePort.start()` was required on the game side when using `addEventListener`; without it, platform-to-game commands did not arrive. This is an implementation detail, not an architectural finding.

### Network and platform API behavior

- The game's script-initiated fetch attempts did not reach the platform API or the external URL because of CSP.
- Server-side API request logs showed only the platform's own authenticated fetch.
- The game could navigate itself to the platform API. That self-navigation reached the server, but it was a cross-site, opaque-origin request and the platform's `SameSite=Lax` session cookie was not sent; the API returned 401. The game could not read the response or retain its own document.
- The sandbox and CSP therefore block direct API access and credentialed script requests, but they do not turn the iframe into a complete network sandbox. Normal server-side authentication and CSRF protections remain necessary. The platform's current session cookie is `SameSite=Lax`.
- The runtime could navigate itself to external URLs. No browser mechanism tested prevented a document from navigating itself. This is a residual limitation for first-party trusted game code; the platform must not place secrets in the runtime or rely on frontend isolation as API authorization.

## Offline verification

The offline sequence was:

1. Load the platform online.
2. Register the platform service worker.
3. Download and cache the test cartridge.
4. Close the entire browser profile/context.
5. Stop the local server.
6. Reopen the same persistent profile with the network offline.
7. Load the platform from the service worker.
8. Launch the cached cartridge.
9. Execute its module, worker, CSS and asset.
10. Save and restore state; relaunch the runtime.
11. Reconnect and confirm the server was reachable again.

Results:

- The platform shell loaded from the service worker in Chromium, Firefox and WebKit (`response.fromServiceWorker()` was true for the shell and platform assets).
- The platform-supplied runtime launched offline in all three engines.
- The worker ran offline.
- The asset loaded offline.
- State saved before the complete close was restored after reopening.
- The runtime could be destroyed and reopened offline.
- The service worker of the platform did not need to control the game iframe; the platform read the package resources from Cache Storage and supplied them to the runtime.
- The runtime itself reported that its `navigator.serviceWorker` API was disabled and its Cache Storage was inaccessible.

This was browser-level offline and full-profile close/reopen verification, not an installed-PWA or real-device test. No Android/iOS/BOOX comparison was possible in this environment.

## Browser and device verification

Actually verified in this environment:

- **Chromium:** Google Chrome 159.0.8154.107 on Linux, headless persistent context.
- **Firefox:** Playwright Firefox 159.0 on Linux.
- **WebKit:** Playwright WebKit 27.2 on Linux (desktop WebKit, not iOS WebKit). Local library dependencies were required to launch this engine.

Not verified:

- iOS Safari or installed iOS PWA.
- Android Chrome or installed Android PWA.
- BOOX Go 7.
- An installed PWA on any platform.
- Actual airplane-mode/OS-level network switching.
- The actual Aviarium production service worker and application bundle.
- Real-device storage eviction and real-device service-worker behaviour.

The current Aviarium supported-device plan still requires the real-device checks; this experiment does not replace them.

## Discovered limitations and open verification items

1. **Self-contained runtime bundles are required.** Same-origin module and worker URL loading fails in the opaque sandbox. The build must produce a self-contained main module and worker, or the platform must add a defined Blob/chunk delivery mechanism. Current web game entries lazily import player components, so packaging needs explicit attention.
2. **CSS-referenced assets were not tested.** The prototype delivered an image asset directly. Fonts, CSS `url()` assets and other referenced resources need a concrete package/resource-map strategy. The runtime cannot fetch same-origin URLs.
3. **No persistent runtime storage.** The runtime cannot use localStorage, IndexedDB, cookies, Cache Storage or service workers. Saves and caches must go through the platform.
4. **The sandbox is not a complete network sandbox.** Script fetch, subresources and frames are controlled by CSP; self-navigation remains possible. Keep API authentication/CSRF server-side and preserve `SameSite` cookie behavior. Do not rely on a GET request for state changes.
5. **Installed-PWA and real-device behaviour is unverified.** This is the principal remaining Phase 2 risk. The experiment used persistent browser profiles, not installed iOS/Android PWAs.
6. **The experiment used a minimal service worker and bundle.** Aviarium's real service worker, package update flow, cache verification, eviction behavior, localization and shared design-system bundling still need Phase 2 integration.
7. **Full-game performance was not measured.** The prototype was small. Bundle sizes and startup overhead for the six real games need measurement in Phase 2.
8. **Same-host package packing is moderate but proportionate.** It requires a self-contained package format and platform resource delivery. It avoids per-game origins and per-game service workers. That trade-off appears preferable to the alternatives for the current requirements.

## Recommendation

Use the **platform-supplied opaque runtime** mechanism demonstrated here.

Do not use direct same-host iframe URL loading with the parent service worker as the production runtime strategy. Do not introduce per-game origins or per-game service workers unless a concrete requirement later demonstrates that this mechanism cannot support it.

The mechanism is viable in desktop Chromium, Firefox and WebKit for the tested requirements. Migration should proceed with this mechanism, subject to:

- Phase 1 package/manifest design;
- Phase 2 integration with Aviarium's actual production build and service worker;
- a mandatory Phase 2 acceptance gate on Android and iOS installed PWAs before Phase 3, using Aviarium's actual production build and service worker; desktop WebKit, mobile emulation and browser-level offline simulation do not substitute;
- preserving platform API authentication/CSRF and normal session-cookie security;
- building self-contained runtime packages, including the shared design system, worker and assets.

Remaining findings identified in the final review are implementation-level except for the beta-graduation/offline-queue data-integrity condition and the required offline test-environment identity behavior, which are explicitly addressed in the updated migration prompt.

## Manual real-device checklist

These checks require an HTTPS origin (the prototype's local HTTP server cannot provide a service worker on a phone) and an installed PWA. Use the Phase 2 Aviarium test build when available.

### Android installed PWA

1. Open the HTTPS test build in Chrome, install it, and open it from the launcher.
2. Open a game, let the package download complete, then save progress.
3. Fully close the app (remove it from the recent-apps list), enable airplane mode, and reopen it from the launcher.
4. Confirm the Aviarium shell, Library artwork and game package load offline.
5. Launch the game, confirm gameplay and worker-backed generation still work, and resume the saved state.
6. Confirm Pause hides the board and timeline; return to Resume.
7. Disable airplane mode and confirm synchronization recovers.
8. In test mode only, confirm Auto Solve is visible; confirm a production build does not expose it.

### iOS installed PWA

1. Open the HTTPS test build in Safari, use Share → Add to Home Screen, and open it from the home screen.
2. Repeat steps 2–8 above.
3. Specifically verify the installed-PWA service worker, cache persistence after a complete swipe-away, and Blob-worker execution.

### BOOX

1. Open the test build in the installed PWA and in Chrome.
2. Record which container opens and whether service-worker/offline behavior differs.
3. Do not treat Chrome opening instead of the installed PWA as a migration failure; it is a separate existing browser/PWA behaviour.

For every device, record what was verified, what was only emulated, and what was unavailable.
