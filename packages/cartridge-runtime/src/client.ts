import {
  commandAllowedInMode, controlRequestAllowedInMode, modeAllowsStateChanges, runtimeCommandSchema,
  runtimeControlRequestSchema, runtimeHostMessageSchema, runtimeInitSchema, runtimeMessageSchema,
  runtimeNewGameSchema, runtimePreparedSchema, runtimeProtocolVersion, runtimeResultMessageSchema,
  runtimeSharePayloadSchema, type RuntimeAck, type RuntimeCommand, type RuntimeControlAvailability,
  type RuntimeHintAction, type RuntimeHintPresentation, type RuntimeInit, type RuntimeMessage, type RuntimeNewGame,
  type RuntimePackageMeta, type RuntimeResult, type RuntimeSettings, type RuntimeSharePayload, type RuntimeStatus,
} from './protocol.js'

export interface RuntimeClientHandlers {
  /** Called once with the validated init message before the runtime reports ready. */
  onInit(init: RuntimeInit): void | Promise<void>
  /** Called for each deduplicated platform command. */
  onCommand(command: RuntimeCommand): void | Promise<void>
  onSettings(settings: RuntimeSettings): void | Promise<void>
  /** Platform hints-panel interaction intents; the runtime remains authoritative. */
  onHintAction?(action: RuntimeHintAction): void | Promise<void>
}

export interface RuntimeCheckpointRequest {
  data: unknown
  presentation?: unknown
  completed: boolean
}

export interface RuntimeClient {
  readonly instanceId?: string
  readonly attemptId?: string
  readonly testMode: boolean
  status(controls: RuntimeControlAvailability, completed: boolean): void
  checkpoint(request: RuntimeCheckpointRequest): Promise<{ ok: boolean; error?: string }>
  result(result: RuntimeResult): void
  milestone(label?: string): void
  share(payload: RuntimeSharePayload): void
  /** Report a validated/generated level from a seed-review runtime. */
  prepared(level: unknown): void
  controlRequest(action: 'back' | 'reset' | 'pause' | 'resume' | 'share' | 'newGame'): void
  newGame(level: unknown, playOptions?: Record<string, unknown>): void
  /** Publish the platform-owned hint panel state and playable-area geometry. */
  hint(presentation: RuntimeHintPresentation): void
  error(code: string, message: string): void
  closed(): void
  destroy(): void
}

interface PendingCheckpoint {
  resolve(value: { ok: boolean; error?: string }): void
  timer: ReturnType<typeof setTimeout>
}

/**
 * Browser-side protocol client for a cartridge runtime. The platform supplies
 * this module in the self-contained package; it validates host messages and
 * stamps every message with the current instance and attempt identity.
 */
export function startCartridgeRuntime(meta: RuntimePackageMeta, handlers: RuntimeClientHandlers): RuntimeClient {
  let instanceId: string | undefined
  let attemptId: string | undefined
  let attemptMode: RuntimeInit['mode'] | undefined
  let testMode = false
  let port: MessagePort | undefined
  let sequence = 0
  let closed = false
  const seenCommands = new Set<string>()
  const seenHintActions = new Set<string>()
  const pending = new Map<string, PendingCheckpoint>()

  function destroy() {
    closed = true
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer)
      entry.resolve({ ok: false, error: 'runtime_closed' })
      pending.delete(id)
    }
    try { port?.close() } catch { /* already closed */ }
    port = undefined
    window.removeEventListener('message', onWindowMessage)
  }

  function post(message: unknown) {
    if (!port || closed) return false
    const parsed = runtimeMessageSchema.safeParse(message)
    if (!parsed.success) {
      // A malformed outbound message is a bug in the runtime. Do not put it on
      // the channel where the platform would have to trust it.
      return false
    }
    port.postMessage(parsed.data)
    return true
  }

  function base() {
    if (instanceId === undefined || attemptId === undefined) throw new Error('runtime_not_initialized')
    return { instanceId, attemptId, seq: sequence++ }
  }

  function onWindowMessage(event: MessageEvent) {
    if (closed || event.source !== window.parent) return
    if (!event.data || event.data.type !== 'init') return
    const parsed = runtimeInitSchema.safeParse(event.data)
    const channel = event.ports[0]
    if (!parsed.success || !channel) return
    if (port) return
    const init = parsed.data
    if (init.protocolVersion !== runtimeProtocolVersion || !meta.modes.includes(init.mode)) return
    instanceId = init.instanceId
    attemptId = init.attemptId
    attemptMode = init.mode
    testMode = init.testMode
    port = channel
    port.onmessage = onPortMessage
    port.start?.()
    void Promise.resolve().then(() => handlers.onInit(init)).then(() => {
      if (closed) return
      post({
        type: 'ready',
        ...base(),
        protocolVersion: runtimeProtocolVersion,
        packageId: meta.packageId,
        packageVersion: meta.packageVersion,
        contractVersion: meta.contractVersion,
        supportedContractVersions: [...meta.supportedContractVersions],
        modes: [...meta.modes],
        capabilities: { optional: meta.optionalCapabilities },
        controls: meta.standardControls,
      })
    }, reason => {
      if (closed) return
      sendError('init_failed', reason instanceof Error ? reason.message : 'Runtime initialization failed.')
      destroy()
    })
  }

  function onPortMessage(event: MessageEvent) {
    if (closed || !port) return
    const parsed = runtimeHostMessageSchema.safeParse(event.data)
    if (!parsed.success) return
    const message = parsed.data
    if (message.type === 'command') {
      if (seenCommands.has(message.id)) return
      seenCommands.add(message.id)
      if (seenCommands.size > 200) {
        const first = seenCommands.values().next().value
        if (first !== undefined) seenCommands.delete(first)
      }
      if (!attemptMode || !commandAllowedInMode(message.action, attemptMode) ||
          (message.action === 'testComplete' && !testMode)) {
        sendError('command_not_allowed', message.action)
        return
      }
      void Promise.resolve().then(() => handlers.onCommand(message)).then(() => {
        if (message.action === 'shutdown' && !closed) {
          client.closed()
          destroy()
        }
      }, reason => sendError('command_failed', reason instanceof Error ? reason.message : 'Command failed.'))
      return
    }
    if (message.type === 'settings') {
      void Promise.resolve().then(() => handlers.onSettings(message.settings)).catch(() => undefined)
      return
    }
    if (message.type === 'hintAction') {
      if (seenHintActions.has(message.id)) return
      seenHintActions.add(message.id)
      if (seenHintActions.size > 200) {
        const first = seenHintActions.values().next().value
        if (first !== undefined) seenHintActions.delete(first)
      }
      if (!handlers.onHintAction) return
      void Promise.resolve().then(() => handlers.onHintAction?.(message.action)).catch(() => undefined)
      return
    }
    if (message.type === 'ack') {
      const entry = pending.get(message.requestId)
      if (!entry) return
      pending.delete(message.requestId)
      clearTimeout(entry.timer)
      entry.resolve({ ok: message.ok, ...(message.error ? { error: message.error } : {}) })
    }
  }

  function sendError(code: string, message: string) {
    if (!instanceId || !attemptId) return
    post({ type: 'error', ...base(), code: code.slice(0, 80), message: message.slice(0, 1000) })
  }

  const client: RuntimeClient = {
    get instanceId() { return instanceId },
    get attemptId() { return attemptId },
    get testMode() { return testMode },
    status(controls, completed) {
      if (!instanceId || !attemptId) return
      post({ type: 'status', ...base(), controls, completed })
    },
    checkpoint(request) {
      if (!instanceId || !attemptId || !attemptMode || !modeAllowsStateChanges(attemptMode)) {
        return Promise.resolve({ ok: false, error: 'state_change_not_allowed' })
      }
      const id = crypto.randomUUID().replaceAll('-', '').slice(0, 48)
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          pending.delete(id)
          resolve({ ok: false, error: 'checkpoint_timeout' })
        }, 15_000)
        pending.set(id, { resolve, timer })
        const sent = post({
          type: 'checkpoint', ...base(), requestId: id, data: request.data, completed: request.completed,
          ...(request.presentation === undefined ? {} : { presentation: request.presentation }),
        })
        if (!sent) {
          clearTimeout(timer)
          pending.delete(id)
          resolve({ ok: false, error: 'channel_closed' })
        }
      })
    },
    result(result) {
      if (!instanceId || !attemptId || !attemptMode || !modeAllowsStateChanges(attemptMode)) return
      post(runtimeResultMessageSchema.parse({ type: 'result', ...base(), result }))
    },
    milestone(label) {
      if (!instanceId || !attemptId || !attemptMode || !modeAllowsStateChanges(attemptMode)) return
      post({ type: 'milestone', ...base(), ...(label ? { label: label.slice(0, 200) } : {}) })
    },
    share(payload) {
      if (!instanceId || !attemptId || !attemptMode) return
      if (!controlRequestAllowedInMode('share', attemptMode)) return
      post({ type: 'share', ...base(), payload: runtimeSharePayloadSchema.parse(payload) })
    },
    prepared(level) {
      if (!instanceId || !attemptId || attemptMode !== 'seed-review') return
      post(runtimePreparedSchema.parse({ type: 'prepared', ...base(), level }))
    },
    controlRequest(action) {
      if (!instanceId || !attemptId || !attemptMode) return
      if (!controlRequestAllowedInMode(action, attemptMode)) {
        sendError('control_not_allowed', action)
        return
      }
      post(runtimeControlRequestSchema.parse({ type: 'controlRequest', ...base(), action }))
    },
    newGame(level, playOptions) {
      if (!instanceId || !attemptId || !attemptMode || attemptMode !== 'gameplay') return
      post(runtimeNewGameSchema.parse({ type: 'newGame', ...base(), level,
        ...(playOptions === undefined ? {} : { playOptions }) }) as RuntimeNewGame)
    },
    hint(presentation) {
      if (!instanceId || !attemptId || !attemptMode) return
      if (attemptMode !== 'gameplay' && attemptMode !== 'review') return
      post({ type: 'hint', ...base(), ...presentation })
    },
    error: sendError,
    closed() {
      if (!instanceId || !attemptId) return
      post({ type: 'closed', ...base() })
    },
    destroy,
  }

  window.addEventListener('message', onWindowMessage)
  window.parent.postMessage({
    type: 'hello', protocolVersion: runtimeProtocolVersion,
    packageId: meta.packageId, packageVersion: meta.packageVersion,
    contractVersion: meta.contractVersion, supportedContractVersions: [...meta.supportedContractVersions],
    modes: [...meta.modes],
  }, '*')
  return client
}

export type { RuntimeAck, RuntimeMessage, RuntimeStatus }
