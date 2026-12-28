import { z, type RefinementCtx } from 'zod'
import { optionalCapabilitiesSchema, runtimeModeSchema, standardControlsSchema, type OptionalCartridgeCapabilities, type RuntimeMode, type StandardControls } from '../../cartridge-sdk/src/manifest.js'
import { presentationFactsSchema, type PresentationFacts } from '../../game-sdk/src/presentation.js'

/**
 * The runtime protocol is small, typed and versioned. The platform owns
 * creation and lifecycle; the isolated runtime owns gameplay and game-specific
 * computation. Game save data stays game-owned and is opaque to this layer.
 */
/**
 * Runtime protocol version 3 adds the platform-owned strategic hint panel:
 * runtime-to-host hint presentation/layout state and host-to-runtime hint
 * actions. The host keeps protocol version 2 for cached contract-2 packages,
 * which render their embedded panel until they update.
 */
export const runtimeProtocolVersion = 3
export const supportedRuntimeProtocolVersions = [2, 3] as const
export type RuntimeProtocolVersion = typeof supportedRuntimeProtocolVersions[number]
export const runtimeProtocolVersionSchema = z.union([z.literal(2), z.literal(3)])

export const runtimeModeList = ['gameplay', 'review', 'seed-review', 'guide-demo'] as const

const id = z.string().min(1).max(128)
const requestId = z.string().min(1).max(64)
const preferenceValue = z.union([z.boolean(), z.number().finite(), z.string().max(400), z.null()])
export const runtimePreferencesSchema = z.record(z.string(), preferenceValue)
export type RuntimePreferences = z.infer<typeof runtimePreferencesSchema>

const playlistField = z.record(z.string(), preferenceValue)

export const runtimeControlAvailabilitySchema = z.strictObject({
  back: z.boolean(),
  autoSolve: z.boolean(),
  reset: z.boolean(),
  share: z.boolean(),
  pauseResume: z.boolean(),
})
export type RuntimeControlAvailability = z.infer<typeof runtimeControlAvailabilitySchema>

export const runtimeResultSchema = z.strictObject({
  title: z.string().min(1).max(200).optional(),
  primary: z.number().finite(),
  metrics: z.array(z.strictObject({
    label: z.string().min(1).max(200),
    value: z.number().finite(),
    format: z.enum(['time', 'number']).optional(),
  })).max(4).optional(),
  celebrate: z.boolean(),
  ranked: z.boolean(),
  /** Ask the platform to start a new attempt after the result sheet closes. */
  newGame: z.boolean().optional(),
})
export type RuntimeResult = z.infer<typeof runtimeResultSchema>

export const runtimeSharePayloadSchema = z.strictObject({
  kind: z.literal('seed'),
  /** Game-owned, platform-displayed seed code. The platform never parses it. */
  code: z.string().min(1).max(4000),
})
export type RuntimeSharePayload = z.infer<typeof runtimeSharePayloadSchema>

export const runtimeSettingsSchema = z.strictObject({
  preferences: runtimePreferencesSchema,
  reader: z.boolean(),
  reducedMotion: z.boolean(),
  themeMode: z.enum(['light', 'dark']),
  locale: z.string().min(2).max(16),
})
export type RuntimeSettings = z.infer<typeof runtimeSettingsSchema>

/** Handshake before the private channel exists. Validated by source window identity. */
export const runtimeHelloSchema = z.strictObject({
  type: z.literal('hello'),
  protocolVersion: runtimeProtocolVersionSchema,
  packageId: z.string().min(1).max(64),
  packageVersion: z.number().int().positive(),
  contractVersion: z.number().int().positive(),
  supportedContractVersions: z.array(z.number().int().positive()).min(1),
  modes: z.array(runtimeModeSchema).min(2),
})
export type RuntimeHello = z.infer<typeof runtimeHelloSchema>

export const runtimeInitSchema = z.strictObject({
  type: z.literal('init'),
  protocolVersion: runtimeProtocolVersionSchema,
  instanceId: id,
  attemptId: id,
  mode: runtimeModeSchema,
  gameId: z.string().min(1).max(64),
  level: z.unknown(),
  pack: z.unknown().optional(),
  /** Existing game-owned save data; omitted for a new attempt. */
  initialState: z.unknown().optional(),
  preferences: runtimePreferencesSchema,
  playOptions: playlistField,
  reader: z.boolean(),
  reducedMotion: z.boolean(),
  themeMode: z.enum(['light', 'dark']),
  /** Server-confirmed test-environment identity; never inferred from the URL. */
  testMode: z.boolean(),
  allowNewGame: z.boolean(),
  capabilities: optionalCapabilitiesSchema,
  controls: standardControlsSchema,
  theme: z.strictObject({
    className: z.string().min(1).max(64),
    palette: z.strictObject({ light: z.record(z.string(), z.string()), dark: z.record(z.string(), z.string()) }),
  }),
  locale: z.string().min(2).max(16),
  defaultLocale: z.string().min(2).max(16),
  locales: z.record(z.string(), z.record(z.string(), z.string())),
  platformLabels: z.record(z.string(), z.string()),
  /** Declared resources of the current verified package only, as data URLs. */
  resources: z.record(z.string(), z.string()).default({}),
  /** Self-contained worker sources of the current package only. */
  workers: z.record(z.string(), z.string()).default({}),
  demoId: z.string().max(64).optional(),
  seedInput: z.strictObject({
    code: z.string().max(4000).optional(),
    /** Raw seed for platform-selected Quick Play, pool and challenge seeds. */
    seed: z.string().min(1).max(200).optional(),
    /** Generator version for a raw seed. Defaults to the runtime's current version. */
    version: z.number().int().positive().optional(),
    /** Game-owned generation options such as difficulty. */
    board: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
  challenge: z.boolean(),
  replay: z.boolean(),
  /** The viewer's previous best on the primary leaderboard board. */
  personalBest: z.number().finite().optional(),
  /** Deprecated compatibility aliases for packages built before personalBest. */
  bestMs: z.number().finite().optional(),
  bestScore: z.number().finite().optional(),
})
export type RuntimeInit = z.infer<typeof runtimeInitSchema>

export const runtimeCommandActionSchema = z.enum([
  'pause', 'resume', 'suspend', 'reset', 'testComplete', 'requestShare', 'checkpoint', 'newGame', 'shutdown',
])
export type RuntimeCommandAction = z.infer<typeof runtimeCommandActionSchema>

export const runtimeCommandSchema = z.strictObject({
  type: z.literal('command'),
  id: requestId,
  action: runtimeCommandActionSchema,
})
export type RuntimeCommand = z.infer<typeof runtimeCommandSchema>

export const runtimeHostSettingsSchema = z.strictObject({
  type: z.literal('settings'),
  settings: runtimeSettingsSchema,
})
export type RuntimeHostSettings = z.infer<typeof runtimeHostSettingsSchema>

export const runtimeAckSchema = z.strictObject({
  type: z.literal('ack'),
  kind: z.literal('checkpoint'),
  requestId,
  ok: z.boolean(),
  error: z.string().max(400).optional(),
})
export type RuntimeAck = z.infer<typeof runtimeAckSchema>

/**
 * Platform interaction intents for the strategic hint panel. The runtime keeps
 * authority over stage bounds, cooldown enforcement, accounting and saves; the
 * platform only asks to close or move through the hint and waits for updated
 * hint state. Added in runtime protocol v3.
 */
export const runtimeHintActionSchema = z.enum(['close', 'previous', 'next', 'reveal'])
export type RuntimeHintAction = z.infer<typeof runtimeHintActionSchema>

export const runtimeHintActionMessageSchema = z.strictObject({
  type: z.literal('hintAction'),
  id: requestId,
  action: runtimeHintActionSchema,
})
export type RuntimeHintActionMessage = z.infer<typeof runtimeHintActionMessageSchema>

export const runtimeHostMessageSchema = z.union([
  runtimeInitSchema, runtimeCommandSchema, runtimeHostSettingsSchema, runtimeAckSchema,
  runtimeHintActionMessageSchema,
])
export type RuntimeHostMessage = z.infer<typeof runtimeHostMessageSchema>

const runtimeMessageBase = {
  instanceId: id,
  attemptId: id,
  seq: z.number().int().nonnegative(),
}

export const runtimeReadySchema = z.strictObject({
  type: z.literal('ready'),
  ...runtimeMessageBase,
  protocolVersion: runtimeProtocolVersionSchema,
  packageId: z.string().min(1).max(64),
  packageVersion: z.number().int().positive(),
  contractVersion: z.number().int().positive(),
  supportedContractVersions: z.array(z.number().int().positive()).min(1),
  modes: z.array(runtimeModeSchema).min(2),
  capabilities: z.strictObject({ optional: optionalCapabilitiesSchema }),
  controls: standardControlsSchema,
})
export type RuntimeReady = z.infer<typeof runtimeReadySchema>

export const runtimeStatusSchema = z.strictObject({
  type: z.literal('status'),
  ...runtimeMessageBase,
  controls: runtimeControlAvailabilitySchema,
  completed: z.boolean(),
})
export type RuntimeStatus = z.infer<typeof runtimeStatusSchema>

export const runtimeCheckpointSchema = z.strictObject({
  type: z.literal('checkpoint'),
  ...runtimeMessageBase,
  requestId,
  data: z.unknown(),
  presentation: presentationFactsSchema.optional(),
  completed: z.boolean(),
})
export type RuntimeCheckpoint = z.infer<typeof runtimeCheckpointSchema>

export const runtimeResultMessageSchema = z.strictObject({
  type: z.literal('result'),
  ...runtimeMessageBase,
  result: runtimeResultSchema,
})
export type RuntimeResultMessage = z.infer<typeof runtimeResultMessageSchema>

export const runtimeMilestoneSchema = z.strictObject({
  type: z.literal('milestone'),
  ...runtimeMessageBase,
  label: z.string().min(1).max(200).optional(),
})
export type RuntimeMilestone = z.infer<typeof runtimeMilestoneSchema>

export const runtimeShareSchema = z.strictObject({
  type: z.literal('share'),
  ...runtimeMessageBase,
  payload: runtimeSharePayloadSchema,
})
export type RuntimeShare = z.infer<typeof runtimeShareSchema>

/**
 * A seed-review/generation runtime reports the game-owned level it prepared.
 * The platform owns attempts and saves; this message only hands over data.
 */
export const runtimePreparedSchema = z.strictObject({
  type: z.literal('prepared'),
  ...runtimeMessageBase,
  level: z.unknown(),
})
export type RuntimePrepared = z.infer<typeof runtimePreparedSchema>

const hintOpenFields = {
  open: z.literal(true),
  /** Game-localized technique/message title and explanation; plain text only. */
  title: z.string().min(1).max(300),
  body: z.string().min(1).max(6000),
  /**
   * Top of the playable content in runtime-viewport CSS pixels. Aviarium uses
   * it to size the panel over the platform top bar and runtime header without
   * moving the board or controls.
   */
  playAreaTop: z.number().finite().min(0).max(100_000),
  /** Present for staged deductions; absent for transient messages. */
  step: z.number().int().min(1).max(8).optional(),
  revealedStep: z.number().int().min(1).max(8).optional(),
  steps: z.number().int().min(1).max(8).optional(),
  /** Cooldown snapshot; the platform animates it locally and the game enforces it. */
  coolingDown: z.boolean().optional(),
  remainingMs: z.number().finite().min(0).max(86_400_000).optional(),
  durationMs: z.number().finite().min(0).max(86_400_000).optional(),
  /** Increment to request attention glow on the existing open panel. */
  glowKey: z.number().int().nonnegative().optional(),
  /** Increment when a reveal request is refused so the forward control can shake. */
  nextShakeKey: z.number().int().nonnegative().optional(),
}

function validateHintPresentation(value: {
  open: boolean
  step?: number
  revealedStep?: number
  steps?: number
  coolingDown?: boolean
  remainingMs?: number
  durationMs?: number
}, context: RefinementCtx) {
  if (!value.open || value.step === undefined) return
  if (value.revealedStep === undefined || value.steps === undefined) {
    context.addIssue({ code: 'custom', path: ['step'], message: 'staged hints require revealedStep and steps' })
    return
  }
  if (value.step > value.revealedStep || value.revealedStep > value.steps) {
    context.addIssue({ code: 'custom', path: ['step'], message: 'hint stage is outside the revealed progression' })
  }
  if (value.coolingDown === undefined || value.remainingMs === undefined || value.durationMs === undefined) {
    context.addIssue({ code: 'custom', path: ['coolingDown'], message: 'staged hints require a cooldown snapshot' })
  }
}

/** Runtime-owned hint panel state before transport identity is attached. */
export const runtimeHintPresentationSchema = z.discriminatedUnion('open', [
  z.strictObject({ open: z.literal(false) }),
  z.strictObject(hintOpenFields),
]).superRefine(validateHintPresentation)
export type RuntimeHintPresentation = z.infer<typeof runtimeHintPresentationSchema>

export const runtimeHintSchema = z.discriminatedUnion('open', [
  z.strictObject({ type: z.literal('hint'), ...runtimeMessageBase, open: z.literal(false) }),
  z.strictObject({ type: z.literal('hint'), ...runtimeMessageBase, ...hintOpenFields }),
]).superRefine(validateHintPresentation)
export type RuntimeHint = z.infer<typeof runtimeHintSchema>

export const runtimeControlRequestSchema = z.strictObject({
  type: z.literal('controlRequest'),
  ...runtimeMessageBase,
  action: z.enum(['back', 'reset', 'pause', 'resume', 'share', 'newGame']),
})
export type RuntimeControlRequest = z.infer<typeof runtimeControlRequestSchema>

export const runtimeNewGameSchema = z.strictObject({
  type: z.literal('newGame'),
  ...runtimeMessageBase,
  level: z.unknown(),
  playOptions: playlistField.optional(),
})
export type RuntimeNewGame = z.infer<typeof runtimeNewGameSchema>

export const runtimeErrorSchema = z.strictObject({
  type: z.literal('error'),
  ...runtimeMessageBase,
  code: z.string().min(1).max(80),
  message: z.string().max(1000),
})
export type RuntimeError = z.infer<typeof runtimeErrorSchema>

export const runtimeClosedSchema = z.strictObject({
  type: z.literal('closed'),
  ...runtimeMessageBase,
})
export type RuntimeClosed = z.infer<typeof runtimeClosedSchema>

export const runtimeMessageSchema = z.union([
  runtimeReadySchema, runtimeStatusSchema, runtimeCheckpointSchema,
  runtimeResultMessageSchema, runtimeMilestoneSchema, runtimeShareSchema, runtimePreparedSchema,
  runtimeHintSchema, runtimeControlRequestSchema, runtimeNewGameSchema, runtimeErrorSchema, runtimeClosedSchema,
])
export type RuntimeMessage = z.infer<typeof runtimeMessageSchema>

/** Only gameplay may create or change saved attempts. Review and demo modes are inert. */
export function modeAllowsStateChanges(mode: RuntimeMode): boolean {
  return mode === 'gameplay'
}

/** Platform commands that a runtime mode may receive. */
export function commandAllowedInMode(action: RuntimeCommandAction, mode: RuntimeMode): boolean {
  switch (action) {
    case 'testComplete':
    case 'reset':
    case 'checkpoint':
    case 'newGame':
      return mode === 'gameplay'
    case 'pause':
    case 'resume':
    case 'suspend':
      return mode === 'gameplay'
    case 'requestShare':
      return mode === 'gameplay' || mode === 'review'
    case 'shutdown':
      return true
  }
}

/** Runtime control requests route through platform-owned actions. */
export function controlRequestAllowedInMode(action: RuntimeControlRequest['action'], mode: RuntimeMode): boolean {
  switch (action) {
    case 'reset':
      return mode === 'gameplay'
    case 'pause':
    case 'resume':
    case 'newGame':
      return mode === 'gameplay'
    case 'share':
      return mode === 'gameplay' || mode === 'review'
    case 'back':
      return true
  }
}

export interface RuntimePackageMeta {
  packageId: string
  packageVersion: number
  contractVersion: number
  supportedContractVersions: readonly number[]
  modes: readonly RuntimeMode[]
  optionalCapabilities: OptionalCartridgeCapabilities
  standardControls: StandardControls
}

export { presentationFactsSchema }
export type { PresentationFacts }
