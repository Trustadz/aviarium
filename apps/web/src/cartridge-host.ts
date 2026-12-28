import type { CartridgeLocaleResources, CartridgeManifest, RuntimeMode } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import {
  cartridgeCatalogSchema, cartridgePackageSchema, commandAllowedInMode, hostRuntimeVersions,
  packageIsCompatible, resourceDataUrl, runtimeAckSchema, runtimeCommandSchema, runtimeHintActionMessageSchema,
  runtimeHostMessageSchema, runtimeHelloSchema, runtimeInitSchema, runtimeProtocolForContractVersion,
  runtimeProtocolVersion, RuntimeMessageGuard,
  type CartridgePackage, type RuntimeCommandAction, type RuntimeControlAvailability, type RuntimeHello,
  type RuntimeHint, type RuntimeHintAction, type RuntimeInit, type RuntimeMessage, type RuntimeProtocolVersion,
  type RuntimeResult, type RuntimeSharePayload,
} from '../../../packages/cartridge-runtime/src/index.js'
import { attemptHeader } from '../../../packages/game-sdk/src/progress.js'
import { preparedLevel } from './cartridge-preparation.js'
import { openGameDownload } from './offline.js'
import { downloadDevPackage } from './dev-package.js'

export interface LoadedCartridgePackage {
  package: CartridgePackage
  files: ReadonlyMap<string, Uint8Array>
}

export interface CartridgeHostCallbacks {
  onReady(ready: { capabilities: NonNullable<RuntimeInit['capabilities']>; controls: RuntimeInit['controls']; packageVersion: number }): void
  onStatus(status: { controls: RuntimeControlAvailability; completed: boolean }): void
  onCheckpoint(checkpoint: { data: unknown; presentation?: PresentationFacts; completed: boolean }): Promise<void>
  /** Validated hint panel state/content and playable-area geometry from the runtime. */
  onHint?(hint: RuntimeHint): void
  onResult(result: RuntimeResult): void
  onMilestone(label?: string): Promise<void>
  onShare(payload: RuntimeSharePayload): void
  onPrepared(level: unknown): void
  onControlRequest(action: 'back' | 'reset' | 'pause' | 'resume' | 'share' | 'newGame'): void
  onNewGame(level: unknown, playOptions?: Record<string, unknown>): Promise<void>
  onError(error: { code: string; message: string; fatal: boolean }): void
  onClosed(): void
}

export interface CartridgeHostOptions extends CartridgeHostCallbacks {
  gameId: string
  instanceId: string
  attemptId: string
  mode: RuntimeMode
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
  locale: string
  platformLabels: Record<string, string>
  level: unknown
  pack?: unknown
  initialState?: unknown
  preferences: Record<string, boolean | number | string | null>
  playOptions: Record<string, boolean | number | string | null>
  reader: boolean
  reducedMotion: boolean
  themeMode: 'light' | 'dark'
  testMode: boolean
  allowNewGame: boolean
  challenge: boolean
  replay: boolean
  /** The applicable previous best from the game's primary leaderboard board. */
  personalBest?: number
  nonce: string
  container: HTMLElement
  demoId?: string
  seedInput?: RuntimeInit['seedInput']
  packageLoader?: (gameId: string) => Promise<LoadedCartridgePackage>
}


/** The generic value plus the temporary aliases read by cached older packages. */
export function runtimePersonalBestFields(personalBest: number | undefined):
  Partial<Pick<RuntimeInit, 'personalBest' | 'bestMs' | 'bestScore'>> {
  return personalBest === undefined ? {} : { personalBest, bestMs: personalBest, bestScore: personalBest }
}

/** Read-only messages may arrive before readiness; state changes must wait. */
export function runtimeMessageAllowedBeforeReady(type: string) {
  return type === 'ready' || type === 'prepared' || type === 'status' || type === 'hint' ||
    type === 'error' || type === 'closed'
}

/** Normalize runtime controls against the manifest and test-mode permissions. */
export function runtimeStatusControls(
  controls: RuntimeControlAvailability,
  allowed: CartridgeManifest['standardControls'],
  testMode: boolean,
): RuntimeControlAvailability {
  return {
    back: controls.back && allowed.back,
    autoSolve: controls.autoSolve && allowed.autoSolve && testMode,
    reset: controls.reset && allowed.reset,
    share: controls.share && allowed.share,
    pauseResume: controls.pauseResume && allowed.pauseResume,
  }
}

/** Validate a game checkpoint's platform-owned identity and presentation facts. */
export function runtimeCheckpointValid(
  data: unknown,
  completed: boolean,
  presentation: { facts: readonly { key: string }[] } | undefined,
  gameId: string,
  level: { id?: unknown; revision?: unknown; ruleset?: unknown } | undefined,
  declaredFacts: readonly string[],
): boolean {
  const header = attemptHeader.safeParse(data)
  if (!header.success || !level || header.data.game !== gameId ||
      header.data.level !== level.id || header.data.levelRevision !== level.revision ||
      header.data.ruleset !== level.ruleset || header.data.completed !== completed) return false
  return !presentation || presentation.facts.every(fact => declaredFacts.includes(fact.key))
}

function base64(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < view.length; index += chunk) {
    binary += String.fromCharCode(...view.subarray(index, index + chunk))
  }
  return btoa(binary)
}

async function verifyFile(cache: Cache, file: CartridgePackage['files'][number]) {
  const response = await cache.match(file.url)
  if (!response) throw new Error('cartridge_file_missing')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength !== file.bytes) throw new Error('cartridge_file_size')
  if (!crypto.subtle) throw new Error('crypto_unavailable')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  if ('sha256-' + base64(digest) !== file.integrity) throw new Error('cartridge_integrity')
  return bytes
}

async function readVerifiedPackage(cache: Cache, packageInfo: CartridgePackage, preferredGeneration?: string) {
  const files = new Map<string, Uint8Array>()
  for (const file of packageInfo.files) files.set(file.url, await verifyFile(cache, file))
  if (!files.has(packageInfo.entry)) throw new Error('cartridge_entry_missing')
  if (packageInfo.files.find(file => file.url === packageInfo.entry)?.integrity !== packageInfo.entryIntegrity)
    throw new Error('cartridge_entry_integrity')
  const declared = new Set(packageInfo.files.map(file => file.url))
  for (const url of [...Object.values(packageInfo.workers), ...packageInfo.styles,
    ...Object.values(packageInfo.resources).map(resource => resource.url)]) {
    if (!declared.has(url)) throw new Error('cartridge_undeclared_resource')
  }
  const played = await cache.match('/__aviarium/last-played')
  const playedAt = played ? Number(await played.text()) : 0
  return { package: packageInfo, files, playedAt, preferred: packageInfo.generation === preferredGeneration }
}

/**
 * Resolve a verified package from platform Cache Storage. An older compatible
 * package remains playable when a newer update is unavailable or interrupted.
 */
const devPackageDownload = Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV)

async function requestWithTimeout(request: () => Promise<unknown>, timeoutMs = 20_000) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.resolve().then(request),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('cartridge_download_timeout')), timeoutMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function loadVerifiedPackage(gameId: string,
  requestDownload = devPackageDownload ? downloadDevPackage : openGameDownload): Promise<LoadedCartridgePackage> {
  const find = async () => {
    let preferred: string | undefined
    try {
      const response = await fetch('/cartridge-packages.json', { cache: 'no-store' })
      if (response.ok) {
        const catalog = cartridgeCatalogSchema.parse(await response.json())
        preferred = catalog.packages.find(item => item.id === gameId)?.generation
      }
    } catch { /* Offline package metadata is optional; caches are authoritative. */ }
    if (!('caches' in globalThis)) return undefined
    const prefix = 'aviarium-game-' + gameId + '-'
    const candidates: Array<Awaited<ReturnType<typeof readVerifiedPackage>>> = []
    for (const name of (await caches.keys()).filter(key => key.startsWith(prefix))) {
      try {
        const cache = await caches.open(name)
        const meta = await cache.match('/__cartridge-package')
        if (!meta) continue
        const packageInfo = cartridgePackageSchema.parse(JSON.parse(await meta.text()))
        if (packageInfo.id !== gameId) continue
        if (name !== prefix + packageInfo.generation) continue
        if (!packageIsCompatible(packageInfo, hostRuntimeVersions)) continue
        candidates.push(await readVerifiedPackage(cache, packageInfo, preferred))
      } catch { /* A corrupt or incomplete cache is never activated. */ }
    }
    return candidates.sort((left, right) => Number(right.preferred) - Number(left.preferred) ||
      right.package.packageVersion - left.package.packageVersion ||
      right.playedAt - left.playedAt || right.package.generation.localeCompare(left.package.generation))[0]
  }
  const download = async () => {
    if (requestDownload !== downloadDevPackage && typeof navigator !== 'undefined' && navigator.onLine === false) return
    try {
      await requestWithTimeout(() => requestDownload(gameId))
    } catch { /* An existing cached package remains usable when an update is unavailable. */ }
  }
  if (requestDownload === downloadDevPackage) await download()
  const existing = await find()
  if (existing?.preferred) return { package: existing.package, files: existing.files }
  if (existing) {
    // Prefer the current generation when it can be fetched, but never discard
    // a verified older compatible package if the update is unavailable.
    await download()
    const updated = await find()
    if (updated) return { package: updated.package, files: updated.files }
    return { package: existing.package, files: existing.files }
  }
  if (requestDownload !== downloadDevPackage) await download()
  const downloaded = await find()
  if (downloaded) return { package: downloaded.package, files: downloaded.files }
  throw new Error('cartridge_unavailable')
}

export function cartridgeNonce() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="aviarium-csp-nonce"]')
  const value = meta?.content
  if (value && !value.includes('__CSP_NONCE__')) return value
  return crypto.randomUUID().replaceAll('-', '')
}

export function createCartridgeDocument(input: {
  packageInfo: CartridgePackage
  files: ReadonlyMap<string, Uint8Array>
  nonce: string
  locale: string
  themeMode: 'light' | 'dark'
  reader: boolean
  mode?: RuntimeMode
  layoutToken?: string
}) {
  const text = (url: string) => new TextDecoder().decode(input.files.get(url) ?? new Uint8Array())
  const resourceUrls = new Map<string, string>()
  for (const [key, resource] of Object.entries(input.packageInfo.resources)) {
    const bytes = input.files.get(resource.url)
    if (!bytes) throw new Error('cartridge_resource_missing')
    resourceUrls.set(key, resourceDataUrl(bytes, resource.mediaType))
  }
  let css = input.packageInfo.styles.map(text).join('\n')
  for (const [key, dataUrl] of resourceUrls) {
    css = css.split('__CARTRIDGE_RESOURCE__' + key + '__').join(dataUrl)
  }
  css = css.replace(/<\/style/gi, '<\\/style')
  const script = text(input.packageInfo.entry)
  if (/<\/script|<!--|-->/i.test(script)) throw new Error('cartridge_script_unsafe')
  const csp = [
    "default-src 'none'", `script-src 'nonce-${input.nonce}'`, "style-src 'unsafe-inline'",
    'img-src data:', 'worker-src blob:', "connect-src 'none'", "frame-src 'none'", "object-src 'none'",
    "base-uri 'none'", "form-action 'none'", "media-src 'none'", "font-src 'none'",
  ].join('; ')
  const guideLayout = input.mode === 'guide-demo' && input.layoutToken
    ? '<script nonce="' + input.nonce + '">(() => {' +
      'const token=' + JSON.stringify(input.layoutToken) + ';' +
      'let last=-1,frame=0;' +
      'function post(){frame=0;const height=Math.ceil(Math.max(document.body.scrollHeight,document.documentElement.scrollHeight));' +
      'if(height>0&&height!==last){last=height;window.parent.postMessage({type:"platform-guide-height",token,height},"*");}}' +
      'function schedule(){if(!frame)frame=requestAnimationFrame(post);}' +
      'if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(schedule);observer.observe(document.documentElement);observer.observe(document.body);}' +
      'addEventListener("load",schedule);document.addEventListener("transitionend",schedule,true);schedule();' +
      '})();</script>'
    : ''
  return '<!doctype html><html lang="' + input.locale + '" data-theme="' + input.themeMode + '" data-mode="' +
    (input.mode ?? 'gameplay') + '">' +
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<meta http-equiv="Content-Security-Policy" content="' + csp + '"><style>' + css + '</style></head>' +
    '<body class="app' + (input.reader ? ' reader' : '') + '" data-theme="' + input.themeMode + '">' +
    '<div id="cartridge-root"></div><script type="module" nonce="' + input.nonce + '">' + script + '</script>' +
    guideLayout + '</body></html>'
}

interface PendingNewGame {
  resolve(level: unknown, playOptions?: Record<string, unknown>): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

interface PendingHandshake {
  resolve(): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

/**
 * One runtime instance. The platform creates it, verifies its package,
 * supplies only that package's resources, validates every message and tears
 * it down completely when the surface is left.
 */
export class CartridgeHost {
  readonly instanceId: string
  readonly attemptId: string
  readonly mode: RuntimeMode
  private packageInfo: CartridgePackage | undefined
  private port: MessagePort | undefined
  private protocolVersion: RuntimeProtocolVersion = runtimeProtocolVersion
  private iframe: HTMLIFrameElement | undefined
  private guard: RuntimeMessageGuard | undefined
  private files: ReadonlyMap<string, Uint8Array> | undefined
  private destroyed = false
  private helloReceived = false
  private readyVerified = false
  private closedReceived = false
  private pendingPrepared: { level: unknown } | undefined
  private handshake: PendingHandshake | undefined
  private pendingNewGame: PendingNewGame | undefined
  private windowListener = (event: MessageEvent) => this.onWindowMessage(event)
  private closedWaiters: Array<() => void> = []
  private readonly layoutToken = crypto.randomUUID()

  constructor(private readonly options: CartridgeHostOptions) {
    this.instanceId = options.instanceId
    this.attemptId = options.attemptId
    this.mode = options.mode
  }

  async start() {
    const loaded = await (this.options.packageLoader ?? loadVerifiedPackage)(this.options.gameId)
    if (this.destroyed) return
    this.packageInfo = loaded.package
    this.files = loaded.files
    const frame = document.createElement('iframe')
    frame.className = 'cartridge-frame'
    frame.title = this.options.locales[this.options.locale]?.[this.options.manifest.title.key] ??
      this.options.locales[this.options.manifest.localization.default]?.[this.options.manifest.title.key] ??
      this.options.manifest.title.key
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.style.border = '0'
    frame.style.width = '100%'
    frame.style.height = this.mode === 'guide-demo' ? '0px' : '100%'
    this.iframe = frame
    this.options.container.append(frame)
    window.addEventListener('message', this.windowListener)
    frame.srcdoc = createCartridgeDocument({
      packageInfo: loaded.package, files: loaded.files, nonce: this.options.nonce,
      locale: this.options.locale, themeMode: this.options.themeMode, reader: this.options.reader,
      mode: this.mode, layoutToken: this.mode === 'guide-demo' ? this.layoutToken : undefined,
    })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.handshake === handshake) this.handshake = undefined
        reject(new Error('runtime_handshake_timeout'))
        this.fail('runtime_handshake_timeout', 'The cartridge runtime did not complete its handshake.')
      }, 15_000)
      const handshake: PendingHandshake = { resolve, reject, timer }
      this.handshake = handshake
    })
  }

  private onWindowMessage(event: MessageEvent) {
    if (this.destroyed || !this.iframe || event.source !== this.iframe.contentWindow) return
    if (this.mode === 'guide-demo' && event.data?.type === 'platform-guide-height' &&
        event.data.token === this.layoutToken) {
      const height = Number(event.data.height)
      if (Number.isFinite(height) && height > 0) this.iframe.style.height = Math.ceil(height) + 'px'
      return
    }
    if (!event.data || event.data.type !== 'hello') return
    const hello = runtimeHelloSchema.safeParse(event.data)
    if (!hello.success) {
      this.fail('runtime_hello_invalid', 'The cartridge runtime could not be checked.')
      return
    }
    this.acceptHello(hello.data, event).catch(error => {
      this.fail('runtime_init_failed', error instanceof Error ? error.message : 'The cartridge runtime could not start.')
    })
  }

  private async acceptHello(hello: RuntimeHello, event: MessageEvent) {
    const packageInfo = this.packageInfo
    if (!packageInfo || this.helloReceived) return Promise.resolve()
    // Cached contract-2 packages keep their embedded hint panel and speak
    // protocol 2; contract-3 packages use the platform panel and protocol 3.
    const expectedProtocol = runtimeProtocolForContractVersion(packageInfo.contractVersion)
    if (!expectedProtocol || hello.protocolVersion !== expectedProtocol) throw new Error('runtime_protocol_unsupported')
    if (hello.packageId !== packageInfo.id || hello.packageVersion !== packageInfo.packageVersion ||
        hello.contractVersion !== packageInfo.contractVersion) throw new Error('runtime_package_mismatch')
    if (!packageInfo.supportedContractVersions.some(version => hostRuntimeVersions.contractVersions.includes(version)))
      throw new Error('runtime_contract_unsupported')
    if (!hello.modes.includes(this.mode)) throw new Error('runtime_mode_unsupported')
    this.helloReceived = true
    this.protocolVersion = hello.protocolVersion
    const channel = new MessageChannel()
    this.port = channel.port1
    this.port.onmessage = portEvent => this.onPortMessage(portEvent)
    this.port.start?.()
    this.guard = new RuntimeMessageGuard({
      instanceId: this.instanceId, attemptId: this.attemptId, mode: this.mode,
      protocolVersion: this.protocolVersion,
    })
    const locale = this.options.locale
    const defaultLocale = this.options.manifest.localization.default
    const locales = this.options.locales
    const messages: Record<string, string> = {}
    for (const [key, value] of Object.entries(locales[locale] ?? locales[defaultLocale] ?? {})) messages[key] = value
    const files = this.files
    if (!files) throw new Error('cartridge_files_missing')
    const init: RuntimeInit = runtimeInitSchema.parse({
      type: 'init', protocolVersion: this.protocolVersion, instanceId: this.instanceId, attemptId: this.attemptId,
      mode: this.mode, gameId: this.options.gameId, level: this.options.level, pack: this.options.pack,
      initialState: this.options.initialState, preferences: this.options.preferences,
      playOptions: this.options.playOptions, reader: this.options.reader,
      reducedMotion: this.options.reducedMotion, themeMode: this.options.themeMode,
      testMode: this.options.testMode, allowNewGame: this.options.allowNewGame,
      capabilities: this.options.manifest.capabilities.optional,
      controls: this.options.manifest.standardControls,
      theme: this.options.manifest.theme,
      locale, defaultLocale,
      locales: {
        [locale]: messages,
        [defaultLocale]: locales[defaultLocale] ?? {},
      },
      platformLabels: this.options.platformLabels,
      resources: Object.fromEntries(Object.entries(packageInfo.resources).map(([key, resource]) => {
        const bytes = files.get(resource.url)
        if (!bytes) throw new Error('cartridge_resource_missing')
        return [key, resourceDataUrl(bytes, resource.mediaType)]
      })),
      workers: Object.fromEntries(Object.entries(packageInfo.workers).map(([name, url]) => {
        const bytes = files.get(url)
        if (!bytes) throw new Error('cartridge_worker_missing')
        return [name, new TextDecoder().decode(bytes)]
      })),
      ...(this.options.demoId ? { demoId: this.options.demoId } : {}),
      ...(this.options.seedInput ? { seedInput: this.options.seedInput } : {}),
      challenge: this.options.challenge, replay: this.options.replay,
      ...runtimePersonalBestFields(this.options.personalBest),
    })
    ;(event.source as WindowProxy).postMessage(init, '*', [channel.port2])
    return Promise.resolve()
  }

  private onPortMessage(event: MessageEvent) {
    if (this.destroyed || !this.guard || this.closedReceived) return
    const acceptance = this.guard.accept(event.data)
    if (!acceptance.ok) {
      const data = event.data as { type?: unknown; requestId?: unknown }
      if (data?.type === 'checkpoint' && typeof data.requestId === 'string') {
        this.ack(data.requestId, false, acceptance.reason)
      }
      return
    }
    const message = acceptance.message
    if (!this.readyVerified && !runtimeMessageAllowedBeforeReady(message.type)) {
      if (message.type === 'checkpoint')
        this.ack(message.requestId, false, 'runtime_not_ready')
      return
    }
    switch (message.type) {
      case 'ready': this.onReady(message); break
      case 'status': this.options.onStatus({
        controls: this.statusControls(message.controls), completed: message.completed,
      }); break
      case 'checkpoint': void this.handleCheckpoint(message); break
      case 'hint': this.options.onHint?.(message); break
      case 'result': this.options.onResult(message.result); break
      case 'milestone': void this.handleMilestone(message.label); break
      case 'share': this.options.onShare(message.payload); break
      case 'prepared': {
        const level = preparedLevel(message.level, this.options.gameId)
        if (!level) {
          this.options.onError({ code: 'prepared_level_invalid', message: 'The prepared level is invalid.', fatal: false })
        } else if (this.readyVerified) this.options.onPrepared(level)
        else if (!this.pendingPrepared) this.pendingPrepared = { level }
        break
      }
      case 'controlRequest': this.options.onControlRequest(message.action); break
      case 'newGame': void this.handleNewGame(message.level, message.playOptions); break
      case 'error':
        this.options.onError({ code: message.code, message: message.message, fatal: message.code === 'init_failed' })
        break
      case 'closed':
        this.closedReceived = true
        for (const resolve of this.closedWaiters.splice(0)) resolve()
        if (!this.destroyed) this.options.onClosed()
        break
    }
  }

  private statusControls(controls: RuntimeControlAvailability): RuntimeControlAvailability {
    return runtimeStatusControls(controls, this.options.manifest.standardControls, this.options.testMode)
  }

  private onReady(ready: Extract<RuntimeMessage, { type: 'ready' }>) {
    if (this.readyVerified) {
      this.fail('runtime_ready_duplicate', 'The cartridge runtime reported readiness twice.')
      return
    }
    if (!this.packageInfo || ready.packageId !== this.packageInfo.id ||
        ready.packageVersion !== this.packageInfo.packageVersion ||
        ready.contractVersion !== this.packageInfo.contractVersion ||
        ready.protocolVersion !== this.protocolVersion ||
        !ready.modes.includes(this.mode)) {
      this.fail('runtime_ready_mismatch', 'The cartridge runtime is incompatible with Aviarium.')
      return
    }
    const handshake = this.handshake
    this.handshake = undefined
    if (handshake) {
      clearTimeout(handshake.timer)
      handshake.resolve()
    }
    this.readyVerified = true
    this.options.onReady({ capabilities: this.options.manifest.capabilities.optional, controls: ready.controls,
      packageVersion: ready.packageVersion })
    const pendingPrepared = this.pendingPrepared
    this.pendingPrepared = undefined
    if (pendingPrepared) this.options.onPrepared(pendingPrepared.level)
  }

  private async handleCheckpoint(message: Extract<RuntimeMessage, { type: 'checkpoint' }>) {
    if (!message.data || typeof message.data !== 'object') {
      this.ack(message.requestId, false, 'invalid_checkpoint')
      return
    }
    if (!runtimeCheckpointValid(message.data, message.completed, message.presentation, this.options.gameId,
      this.options.level as { id?: unknown; revision?: unknown; ruleset?: unknown } | undefined,
      (this.options.manifest.presentationFacts ?? []).map(fact => fact.key))) {
      this.ack(message.requestId, false, 'invalid_checkpoint')
      return
    }
    try {
      await this.options.onCheckpoint({
        data: message.data, completed: message.completed,
        ...(message.presentation ? { presentation: message.presentation } : {}),
      })
      this.ack(message.requestId, true)
    } catch (error) {
      this.ack(message.requestId, false, error instanceof Error ? error.message : 'save_failed')
    }
  }

  private async handleMilestone(label?: string) {
    this.sendCommand('suspend')
    try {
      await this.options.onMilestone(label)
    } catch (error) {
      this.options.onError({ code: 'milestone_failed', message: error instanceof Error ? error.message : 'milestone_failed',
        fatal: false })
    } finally {
      this.sendCommand('resume')
    }
  }

  private async handleNewGame(level: unknown, playOptions?: Record<string, unknown>) {
    const pending = this.pendingNewGame
    this.pendingNewGame = undefined
    if (!pending) return
    clearTimeout(pending.timer)
    const parsed = preparedLevel(level, this.options.gameId)
    if (!this.options.allowNewGame || !parsed) {
      pending.reject(new Error('new_game_not_allowed'))
      this.options.onError({ code: 'new_game_not_allowed', message: 'The cartridge could not start a new game.',
        fatal: false })
      return
    }
    pending.resolve(parsed, playOptions)
    try {
      await this.options.onNewGame(parsed, playOptions)
    } catch (error) {
      this.options.onError({ code: 'new_game_failed', message: error instanceof Error ? error.message : 'new_game_failed',
        fatal: false })
    }
  }

  private ack(requestId: string, ok: boolean, error?: string) {
    if (!this.port || this.destroyed) return
    const ack = runtimeAckSchema.parse({ type: 'ack', kind: 'checkpoint', requestId, ok,
      ...(error ? { error: error.slice(0, 400) } : {}) })
    this.port.postMessage(ack)
  }

  private fail(code: string, message: string) {
    if (this.destroyed) return
    this.pendingPrepared = undefined
    this.options.onError({ code, message, fatal: true })
    const handshake = this.handshake
    this.handshake = undefined
    if (handshake) {
      clearTimeout(handshake.timer)
      handshake.reject(new Error(code))
    }
    this.destroy()
  }

  sendCommand(action: RuntimeCommandAction) {
    if (this.destroyed || !this.port || this.closedReceived) return false
    if (action === 'testComplete' && !this.options.testMode) return false
    if (!commandAllowedInMode(action, this.mode)) return false
    const message = runtimeCommandSchema.parse({ type: 'command', id: crypto.randomUUID(), action })
    this.port.postMessage(message)
    return true
  }

  /**
   * Ask the runtime's platform hint panel to close or navigate. The runtime
   * validates cooldown/stage bounds and answers with authoritative hint state.
   * Cached protocol-2 packages use their embedded panel, so no action is sent.
   */
  sendHintAction(action: RuntimeHintAction) {
    if (this.destroyed || !this.port || this.protocolVersion < 3) return false
    if (this.mode !== 'gameplay' && this.mode !== 'review') return false
    const message = runtimeHintActionMessageSchema.parse({ type: 'hintAction', id: crypto.randomUUID(), action })
    this.port.postMessage(message)
    return true
  }

  requestNewGame() {
    if (this.destroyed || !this.port) return Promise.reject(new Error('runtime_unavailable'))
    if (this.mode !== 'gameplay' || !this.options.allowNewGame || !this.guard)
      return Promise.reject(new Error('new_game_not_allowed'))
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingNewGame?.timer === timer) this.pendingNewGame = undefined
        reject(new Error('new_game_timeout'))
      }, 20_000)
      this.pendingNewGame = {
        resolve: () => { clearTimeout(timer); resolve() },
        reject: error => { clearTimeout(timer); reject(error) },
        timer,
      }
      const sent = this.sendCommand('newGame')
      if (!sent) {
        clearTimeout(timer)
        this.pendingNewGame = undefined
        reject(new Error('new_game_not_allowed'))
      }
    })
  }

  focus() {
    this.iframe?.focus()
  }

  setSettings(settings: { preferences: RuntimeInit['preferences']; reader: boolean; reducedMotion: boolean;
    locale: string; themeMode: 'light' | 'dark' }) {
    if (this.destroyed || !this.port || this.closedReceived) return
    const message = runtimeHostMessageSchema.parse({ type: 'settings', settings })
    this.port.postMessage(message)
  }

  /** Ask the runtime to checkpoint and close, then resolve on its closed acknowledgement. */
  shutdown(timeoutMs = 2000) {
    if (this.destroyed || !this.port) return Promise.resolve()
    return new Promise<void>(resolve => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      this.closedWaiters.push(done)
      if (!this.sendCommand('shutdown')) done()
    })
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.pendingPrepared = undefined
    const handshake = this.handshake
    this.handshake = undefined
    if (handshake) {
      clearTimeout(handshake.timer)
      handshake.reject(new Error('runtime_destroyed'))
    }
    if (this.pendingNewGame) {
      clearTimeout(this.pendingNewGame.timer)
      this.pendingNewGame.reject(new Error('runtime_destroyed'))
      this.pendingNewGame = undefined
    }
    for (const resolve of this.closedWaiters.splice(0)) resolve()
    window.removeEventListener('message', this.windowListener)
    try { this.port?.close() } catch { /* already closed */ }
    this.port = undefined
    this.iframe?.remove()
    this.iframe = undefined
  }
}

export { packageIsCompatible }
