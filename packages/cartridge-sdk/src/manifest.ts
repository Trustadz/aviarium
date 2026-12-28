import { z } from 'zod'
import { presentationFactKeyPattern } from '../../game-sdk/src/presentation.js'

/**
 * The cartridge manifest is data, not code. It describes what Aviarium needs to
 * discover, present and package one game. It never contains components,
 * callbacks, imports, game logic or executable presentation.
 */
export const cartridgeManifestVersion = 3
/**
 * Runtime contract version 3 adds the platform-owned strategic hint panel
 * protocol. Hosts that support it also accept cached contract version 2
 * packages, which keep rendering their embedded panel until they update.
 */
export const cartridgeRuntimeContractVersion = 3
export const cartridgePackageFormatVersion = 1
export const supportedRuntimeContractVersions = [2, 3] as const

export const cartridgeIdPattern = /^[a-z0-9-]{1,64}$/
export const cartridgeCssClassPattern = /^[a-z][a-z0-9-]{0,63}$/
export const cartridgeLocalePattern = /^[a-z]{2}$/
export const cartridgeResourceKeyPattern = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)*$/

/** A reference to one localized string. The resolver decides who owns the key. */
export const localizedTextSchema = z.strictObject({
  source: z.enum(['game', 'platform']),
  key: z.string().min(1).max(4000),
})
export type LocalizedText = z.infer<typeof localizedTextSchema>

const imagePath = z.string().min(1).max(240).regex(/^(?:apps\/web\/|packages\/)[A-Za-z0-9_./-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/)
const sourcePath = z.string().min(1).max(240).regex(/^(?:apps\/web\/|packages\/)[A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|css|json)$/)
const resourcePath = z.string().min(1).max(240).regex(/^(?:apps\/web\/|packages\/)[A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|css|json|avif|gif|jpe?g|png|svg|webp)$/)

export const artworkSchema = z.strictObject({
  mascot: imagePath.optional(),
  cardArt: imagePath,
  darkCardArt: imagePath.optional(),
  appIcon: imagePath,
  darkAppIcon: imagePath,
  continueArt: imagePath,
  wideArt: imagePath.optional(),
  darkWideArt: imagePath.optional(),
  wideArtMobile: imagePath.optional(),
  darkWideArtMobile: imagePath.optional(),
  heroLight: imagePath.optional(),
  heroDark: imagePath.optional(),
  heroMobileLight: imagePath.optional(),
  heroMobileDark: imagePath.optional(),
  challenge: imagePath.optional(),
})
export type CartridgeArtwork = z.infer<typeof artworkSchema>

const colorToken = z.string().min(1).max(200).refine(
  value => !/[;{}<>]/.test(value) && !/url\s*\(/i.test(value) && !/expression\s*\(/i.test(value) && !/[\r\n]/.test(value),
  'Theme token must be a CSS colour value without markup, URLs or arbitrary CSS.',
)

export const themeTokenNames = [
  'surface', 'text', 'muted', 'accent', 'accentStrong', 'buttonText', 'tint', 'border',
  'errorBackground', 'errorText', 'feedback',
] as const

export const requiredThemeTokenNames = [
  'surface', 'text', 'muted', 'accent', 'accentStrong', 'buttonText', 'tint', 'border',
] as const

const palette = z.strictObject({
  surface: colorToken,
  text: colorToken,
  muted: colorToken,
  accent: colorToken,
  accentStrong: colorToken,
  buttonText: colorToken,
  tint: colorToken,
  border: colorToken,
  /** Optional semantic tokens; when omitted the platform palette provides them. */
  errorBackground: colorToken.optional(),
  errorText: colorToken.optional(),
  feedback: colorToken.optional(),
})

export const cartridgeThemeSchema = z.strictObject({
  /** The CSS class Aviarium applies to game-themed platform surfaces. */
  className: z.string().regex(cartridgeCssClassPattern),
  palette: z.strictObject({ light: palette, dark: palette }),
})
export type CartridgeTheme = z.infer<typeof cartridgeThemeSchema>

const trueCapability = z.literal(true)

export const mandatoryCapabilitiesSchema = z.strictObject({
  pauseResume: trueCapability,
  testCompletion: trueCapability,
  saveRestore: trueCapability,
  completionReporting: trueCapability,
  theme: trueCapability,
  sharedControls: trueCapability,
})

export const optionalCapabilitiesSchema = z.strictObject({
  reset: z.boolean(),
  seedSharing: z.boolean(),
  playSeed: z.boolean(),
  hints: z.enum(['none', 'strategic', 'next-step']),
  milestones: z.boolean(),
  packs: z.boolean(),
  // How to Play is mandatory, but this flag remains in the optional wire shape
  // for compatibility with existing deployed runtime packages.
  guide: z.boolean(),
  readerMode: z.boolean(),
  leaderboards: z.boolean(),
  dailyChallenges: z.boolean(),
})
export type OptionalCartridgeCapabilities = z.infer<typeof optionalCapabilitiesSchema>

export const cartridgeCapabilitiesSchema = z.strictObject({
  mandatory: mandatoryCapabilitiesSchema,
  optional: optionalCapabilitiesSchema,
})
export type CartridgeCapabilities = z.infer<typeof cartridgeCapabilitiesSchema>

/** The fixed platform control set. Games describe support and state, not markup. */
export const standardControlsSchema = z.strictObject({
  back: trueCapability,
  autoSolve: trueCapability,
  reset: z.boolean(),
  share: z.boolean(),
  pauseResume: trueCapability,
})
export type StandardControls = z.infer<typeof standardControlsSchema>

export const runtimeModes = ['gameplay', 'review', 'seed-review', 'guide-demo'] as const
export type RuntimeMode = typeof runtimeModes[number]
export const runtimeModeSchema = z.enum(runtimeModes)

export const menuActionIds = ['quick-play', 'play-seed', 'packs', 'leaderboards', 'history', 'how-to-play'] as const
export type MenuActionId = typeof menuActionIds[number]
export const menuActionSchema = z.strictObject({
  id: z.enum(menuActionIds),
  /** Standard actions use platform vocabulary; a game may own a specific label. */
  label: localizedTextSchema,
})
export type CartridgeMenuAction = z.infer<typeof menuActionSchema>

const optionValue = z.union([z.string().min(1).max(120), z.number().finite(), z.boolean()])

/**
 * Other Quick Play generation options and values that must currently be
 * selected. Shared by choice-level availability and field-level conditional
 * visibility. Declarative only: no expressions or executable conditions.
 */
const optionRequiresSchema = z.record(
  z.string().min(1).max(64).regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  z.array(optionValue).min(1).max(32),
)

export const optionChoiceSchema = z.strictObject({
  value: optionValue,
  /** Optional when the platform formats a language-independent value such as a grid size. */
  label: localizedTextSchema.optional(),
  /** See `optionRequiresSchema`. */
  requires: optionRequiresSchema.optional(),
  /**
   * Optional beta-content declaration. The platform offers this choice only
   * while the account's Show beta games preference is on. Data only; the
   * referenced feature and its generator/format stay game-owned.
   */
  beta: z.boolean().optional(),
})
export type CartridgeOptionChoice = z.infer<typeof optionChoiceSchema>
export type CartridgeOptionValue = CartridgeOptionChoice['value']

export const optionFieldSchema = z.strictObject({
  key: z.string().min(1).max(64).regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  label: localizedTextSchema,
  choices: z.array(optionChoiceSchema).min(1).max(32),
  /**
   * Conditional visibility: this field (and its choices) is offered only while
   * the referenced Quick Play fields currently have one of the listed values.
   * Reuses the approved `requires` declaration shape; no separate condition
   * system. Hidden fields are omitted from generation input.
   */
  requires: optionRequiresSchema.optional(),
})
export type CartridgeOptionField = z.infer<typeof optionFieldSchema>

export const playOptionSchema = z.strictObject({
  key: z.string().min(1).max(64).regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  label: localizedTextSchema,
  default: z.boolean(),
})

export const cartridgeOptionsSchema = z.strictObject({
  quickPlay: z.strictObject({
    fields: z.array(optionFieldSchema).max(16),
    defaults: z.record(z.string(), optionValue).optional(),
  }),
  /** Player-owned presentation switches captured with a generated attempt. */
  playOptions: z.array(playOptionSchema).max(16),
})
export type CartridgeOptions = z.infer<typeof cartridgeOptionsSchema>

export const guideDemoIdPattern = /^[a-z0-9-]{1,64}$/

export const guideSectionSchema = z.strictObject({
  title: localizedTextSchema,
  paragraphs: z.array(localizedTextSchema).min(1).max(16),
  /** References one declared demo component; Aviarium supplies the demo host. */
  demo: z.string().regex(guideDemoIdPattern).optional(),
})
export type GuideSection = z.infer<typeof guideSectionSchema>

export const cartridgeGuideSchema = z.strictObject({
  intro: localizedTextSchema.optional(),
  sections: z.array(guideSectionSchema).min(1).max(24),
  /** Demo example ids the game implements; referenced by guide sections. */
  demos: z.array(z.string().regex(guideDemoIdPattern)).max(24).optional(),
})
export type CartridgeGuide = z.infer<typeof cartridgeGuideSchema>

export const presentationFactDeclarationSchema = z.strictObject({
  key: z.string().min(1).max(64).regex(presentationFactKeyPattern),
  label: localizedTextSchema,
  format: z.enum(['number', 'time', 'text']).optional(),
})
export type PresentationFactDeclaration = z.infer<typeof presentationFactDeclarationSchema>

export const runtimeSchema = z.strictObject({
  contractVersion: z.literal(cartridgeRuntimeContractVersion),
  supportedContractVersions: z.array(z.number().int().positive()).min(1),
  packageFormatVersion: z.number().int().positive(),
  packageVersion: z.number().int().positive(),
  modes: z.array(runtimeModeSchema).min(2),
  /** Module entry for the runtime build; the platform packages it self-contained. */
  entry: sourcePath,
  workers: z.array(z.strictObject({
    name: z.string().regex(/^[a-z0-9-]+$/),
    path: sourcePath,
  })).max(8),
  styles: z.array(sourcePath).max(16),
  /** Declared package resources the runtime may resolve. No general fetch proxy. */
  resources: z.array(z.strictObject({
    key: z.string().min(1).max(64).regex(cartridgeResourceKeyPattern),
    path: resourcePath,
    mediaType: z.string().min(1).max(120).optional(),
  })).max(64),
})
export type CartridgeRuntime = z.infer<typeof runtimeSchema>

export const localizationSchema = z.strictObject({
  default: z.string().regex(cartridgeLocalePattern),
  locales: z.record(z.string().regex(cartridgeLocalePattern), z.string().regex(/^[A-Za-z0-9_./-]+\.json$/)),
})
export type CartridgeLocalization = z.infer<typeof localizationSchema>

export const cartridgeManifestSchema = z.strictObject({
  schemaVersion: z.literal(cartridgeManifestVersion),
  id: z.string().regex(cartridgeIdPattern),
  /** Stable registration order for deterministic iteration; visible lists sort by title. */
  order: z.number().int().min(0).max(999),
  title: localizedTextSchema,
  description: localizedTextSchema,
  beta: z.boolean().optional(),
  /** Offer this cartridge only on deployments running TEST_ENVIRONMENT. */
  testOnly: z.boolean().optional(),
  /**
   * Optional beta-content declaration for built-in packs of a stable game:
   * the listed pack IDs are offered only while Show beta games is on. The
   * game's Quick Play beta choices use the per-choice `beta` declaration.
   */
  betaPacks: z.array(z.string().regex(/^[a-z0-9-]{1,64}$/)).max(32).optional(),
  input: z.array(z.enum(['keyboard', 'pointer', 'touch'])).min(1),
  artwork: artworkSchema,
  theme: cartridgeThemeSchema,
  capabilities: cartridgeCapabilitiesSchema,
  standardControls: standardControlsSchema,
  menuActions: z.array(menuActionSchema).min(1).max(menuActionIds.length),
  options: cartridgeOptionsSchema,
  /** Required structured localized instructions; interactive demos are optional. */
  guide: cartridgeGuideSchema,
  presentationFacts: z.array(presentationFactDeclarationSchema).max(32).optional(),
  localization: localizationSchema,
  runtime: runtimeSchema,
})
export type CartridgeManifest = z.infer<typeof cartridgeManifestSchema>

/** Locale resources keyed by locale id, then by message id. */
export type CartridgeLocaleResources = Record<string, Record<string, string>>

export interface GeneratedCartridge {
  /** Repository-relative package directory that owns this manifest. */
  packageDirectory?: string
  manifest: CartridgeManifest
  locales: CartridgeLocaleResources
}
