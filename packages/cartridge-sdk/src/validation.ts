import { gameContractVersion } from '../../game-sdk/src/game.js'
import { validateQuickPlayDependencies } from './quick-play-options.js'
import {
  cartridgeManifestSchema, cartridgeManifestVersion, cartridgePackageFormatVersion,
  mandatoryCapabilitiesSchema, optionalCapabilitiesSchema, runtimeModes, supportedRuntimeContractVersions,
  type CartridgeLocaleResources, type CartridgeManifest, type GeneratedCartridge, type RuntimeMode,
} from './manifest.js'

export class CartridgeContractError extends Error {
  constructor(public code: string, message: string) {
    super('cartridge_contract_invalid: ' + message)
    this.name = 'CartridgeContractError'
  }
}

function fail(code: string, message: string): never {
  throw new CartridgeContractError(code, message)
}

function localizedTexts(value: unknown, path: string, found: { path: string; text: { source: 'game' | 'platform'; key: string } }[]) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => localizedTexts(item, path + '[' + index + ']', found))
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  if ((record.source === 'game' || record.source === 'platform') && typeof record.key === 'string' &&
      Object.keys(record).length === 2) {
    found.push({ path, text: { source: record.source, key: record.key } })
    return
  }
  for (const [key, child] of Object.entries(record)) localizedTexts(child, path + '.' + key, found)
}

/**
 * Validate one manifest against its locale resources. Structural validation
 * comes from the schema; these checks enforce cross-field consistency and
 * remove the possibility of a raw message key or an undeclared capability.
 */
export function validateCartridgeManifest(input: unknown, locales: CartridgeLocaleResources,
  packageDirectory?: string): CartridgeManifest {
  const parsed = cartridgeManifestSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    fail('manifest_schema', (issue?.path.join('.') || 'manifest') + ': ' + (issue?.message ?? 'invalid manifest'))
  }
  const manifest = parsed.data
  const prefix = manifest.id + ': '

  if (manifest.capabilities.mandatory.pauseResume !== true ||
      manifest.capabilities.mandatory.testCompletion !== true ||
      manifest.capabilities.mandatory.saveRestore !== true ||
      manifest.capabilities.mandatory.completionReporting !== true ||
      manifest.capabilities.mandatory.theme !== true ||
      manifest.capabilities.mandatory.sharedControls !== true) {
    fail('mandatory_capability', prefix + 'a mandatory capability is missing')
  }
  // Parse the two capability groups explicitly so an unexpected field cannot
  // hide inside a future schema change.
  mandatoryCapabilitiesSchema.parse(manifest.capabilities.mandatory)
  optionalCapabilitiesSchema.parse(manifest.capabilities.optional)

  const optional = manifest.capabilities.optional
  const controls = manifest.standardControls
  if (controls.reset !== optional.reset)
    fail('control_capability_mismatch', prefix + 'standard reset control does not match the reset capability')
  if (controls.share !== optional.seedSharing)
    fail('control_capability_mismatch', prefix + 'standard share control does not match the seedSharing capability')
  if (optional.dailyChallenges && !optional.leaderboards)
    fail('capability_dependency', prefix + 'dailyChallenges requires leaderboards')
  if (!optional.guide)
    fail('guide_capability', prefix + 'How to Play is mandatory; the guide capability must be true')

  const modes = new Set(manifest.runtime.modes)
  if (modes.size !== manifest.runtime.modes.length)
    fail('duplicate_runtime_mode', prefix + 'runtime modes must be unique')
  if (!modes.has('gameplay') || !modes.has('review'))
    fail('missing_runtime_mode', prefix + 'every game must support gameplay and review runtime modes')
  const guideDemos = manifest.guide.sections.some(section => Boolean(section.demo))
  // The seed-review mode is the generic level-preparation surface. It does
  // not imply user-facing Play Seed or Share; those capabilities remain
  // separate declarations. A game with Play Seed still needs the mode.
  if (optional.playSeed && !modes.has('seed-review'))
    fail('runtime_mode_capability_mismatch', prefix + 'playSeed requires the seed-review runtime mode')
  if (guideDemos !== modes.has('guide-demo'))
    fail('runtime_mode_capability_mismatch', prefix + 'guide-demo runtime mode must match guide demo examples')
  if (!manifest.runtime.entry.startsWith('packages/'))
    fail('runtime_entry', prefix + 'runtime entry must be a self-contained package entry under packages/')

  const ownedDirectory = packageDirectory
    ? packageDirectory.replace(/^packages\//, '').replace(/\/+$/, '')
    : undefined
  const ownedDirectories = ownedDirectory
    ? [ownedDirectory]
    : [manifest.id, 'game-' + manifest.id]
  const traversal = (path: string) => path.split('/').some(segment => segment === '..')
  function ownPackagePath(path: string, label: string, allowPlatform = false): void {
    if (traversal(path)) fail('path_traversal', prefix + label + ' may not traverse directories')
    if (allowPlatform && path.startsWith('apps/web/')) return
    if (!path.startsWith('packages/')) {
      fail('foreign_package_path', prefix + label + ' must be inside the cartridge package')
    }
    const directory = path.slice('packages/'.length).split('/')[0]
    if (!ownedDirectories.includes(directory)) {
      fail('foreign_package_path', prefix + label + ' belongs to package ' + directory +
        ', not ' + (ownedDirectory ?? manifest.id))
    }
  }
  for (const [slot, path] of Object.entries(manifest.artwork)) {
    if (!path) continue
    if (traversal(path)) fail('path_traversal', prefix + 'artwork.' + slot + ' may not traverse directories')
    if (path.startsWith('packages/')) ownPackagePath(path, 'artwork.' + slot)
    else if (!path.startsWith('apps/web/')) {
      fail('foreign_package_path', prefix + 'artwork.' + slot + ' must be a game or platform artwork path')
    }
  }
  ownPackagePath(manifest.runtime.entry, 'runtime.entry')
  for (const [index, style] of manifest.runtime.styles.entries()) ownPackagePath(style, 'runtime.styles[' + index + ']')
  for (const worker of manifest.runtime.workers) ownPackagePath(worker.path, 'runtime.workers.' + worker.name)
  for (const resource of manifest.runtime.resources) ownPackagePath(resource.path, 'runtime.resources.' + resource.key, true)
  for (const [locale, file] of Object.entries(manifest.localization.locales)) {
    if (traversal(file) || file.startsWith('/')) {
      fail('path_traversal', prefix + 'localization.locales.' + locale + ' must stay inside the cartridge package')
    }
  }
  if (guideDemos && !modes.has('guide-demo'))
    fail('runtime_mode_capability_mismatch', prefix + 'guide demos require the guide-demo runtime mode')
  for (const mode of manifest.runtime.modes) {
    if (!runtimeModes.includes(mode)) fail('unknown_runtime_mode', prefix + mode)
  }

  if (manifest.runtime.contractVersion !== manifest.runtime.supportedContractVersions[0])
    fail('contract_version', prefix + 'runtime contract version must be listed in supportedContractVersions')
  if (!manifest.runtime.supportedContractVersions.includes(manifest.runtime.contractVersion))
    fail('contract_version', prefix + 'runtime contract version is not supported by its own package')
  if (new Set(manifest.runtime.supportedContractVersions).size !== manifest.runtime.supportedContractVersions.length)
    fail('contract_version', prefix + 'supportedContractVersions contains duplicates')
  if (manifest.runtime.packageVersion < 1)
    fail('package_version', prefix + 'packageVersion must be positive')

  const actionIds = new Set<string>()
  for (const action of manifest.menuActions) {
    if (actionIds.has(action.id))
      fail('duplicate_menu_action', prefix + 'duplicate menu action ' + action.id)
    actionIds.add(action.id)
    if (action.id === 'play-seed' && !optional.playSeed)
      fail('menu_action_capability', prefix + 'play-seed action requires the playSeed capability')
    if (action.id === 'quick-play' && !modes.has('seed-review'))
      fail('runtime_mode_capability_mismatch', prefix + 'quick-play requires the seed-review runtime mode')
    if (action.id === 'packs' && !optional.packs)
      fail('menu_action_capability', prefix + 'packs action requires the packs capability')
    if (action.id === 'leaderboards' && !optional.leaderboards)
      fail('menu_action_capability', prefix + 'leaderboards action requires the leaderboards capability')
  }
  if (optional.playSeed && !actionIds.has('play-seed'))
    fail('menu_action_capability', prefix + 'playSeed requires a play-seed menu action')
  if (optional.packs && !actionIds.has('packs'))
    fail('menu_action_capability', prefix + 'packs requires a packs menu action')
  if (optional.leaderboards && !actionIds.has('leaderboards'))
    fail('menu_action_capability', prefix + 'leaderboards requires a leaderboards menu action')
  if (!actionIds.has('how-to-play'))
    fail('menu_action_missing', prefix + 'every game requires a how-to-play menu action')

  {
    const demos = manifest.guide.demos ?? []
    if (new Set(demos).size !== demos.length)
      fail('duplicate_guide_demo', prefix + 'guide demos must be unique')
    const referenced = new Set<string>()
    for (const section of manifest.guide.sections) {
      if (!section.demo) continue
      if (!demos.includes(section.demo))
        fail('unknown_guide_demo', prefix + 'guide references undeclared demo ' + section.demo)
      referenced.add(section.demo)
    }
    for (const demo of demos) {
      if (!referenced.has(demo))
        fail('unused_guide_demo', prefix + 'guide declares unused demo ' + demo)
    }
  }

  const optionKeys = new Set<string>()
  for (const field of manifest.options.quickPlay.fields) {
    if (optionKeys.has(field.key))
      fail('duplicate_option', prefix + 'duplicate Quick Play option ' + field.key)
    optionKeys.add(field.key)
    const values = field.choices.map(choice => typeof choice.value + ':' + String(choice.value))
    if (new Set(values).size !== values.length)
      fail('duplicate_option_choice', prefix + 'duplicate choice for option ' + field.key)
  }
  for (const [key, value] of Object.entries(manifest.options.quickPlay.defaults ?? {})) {
    if (!optionKeys.has(key))
      fail('unknown_option_default', prefix + 'default for undeclared Quick Play option ' + key)
    const field = manifest.options.quickPlay.fields.find(item => item.key === key)
    if (field && !field.choices.some(choice => choice.value === value))
      fail('invalid_option_default', prefix + 'default is not a choice of option ' + key)
  }
  const dependencyError = validateQuickPlayDependencies(manifest.options.quickPlay.fields,
    manifest.options.quickPlay.defaults ?? {})
  if (dependencyError) fail(dependencyError.code, prefix + dependencyError.message)
  if (manifest.betaPacks?.length) {
    if (!optional.packs)
      fail('beta_pack_unavailable', prefix + 'betaPacks requires the packs capability')
    if (new Set(manifest.betaPacks).size !== manifest.betaPacks.length)
      fail('duplicate_beta_pack', prefix + 'beta pack IDs must be unique')
  }
  const playKeys = new Set<string>()
  for (const option of manifest.options.playOptions) {
    if (playKeys.has(option.key))
      fail('duplicate_play_option', prefix + 'duplicate play option ' + option.key)
    playKeys.add(option.key)
  }

  const factKeys = new Set<string>()
  for (const fact of manifest.presentationFacts ?? []) {
    if (factKeys.has(fact.key))
      fail('duplicate_presentation_fact', prefix + 'duplicate presentation fact ' + fact.key)
    factKeys.add(fact.key)
  }

  const workerNames = new Set<string>()
  for (const worker of manifest.runtime.workers) {
    if (workerNames.has(worker.name))
      fail('duplicate_worker', prefix + 'duplicate runtime worker ' + worker.name)
    workerNames.add(worker.name)
  }
  if (new Set(manifest.runtime.styles).size !== manifest.runtime.styles.length)
    fail('duplicate_style', prefix + 'runtime styles must be unique')
  const resourceKeys = new Set<string>()
  for (const resource of manifest.runtime.resources) {
    if (resourceKeys.has(resource.key))
      fail('duplicate_resource', prefix + 'duplicate runtime resource ' + resource.key)
    resourceKeys.add(resource.key)
  }

  if (!manifest.localization.locales[manifest.localization.default])
    fail('missing_default_locale', prefix + 'default locale resource is missing')
  const defaultResources = locales[manifest.localization.default]
  if (!defaultResources) fail('missing_locale_resources', prefix + 'missing resources for ' + manifest.localization.default)

  if (manifest.title.source !== 'game' || manifest.description.source !== 'game')
    fail('manifest_text_source', prefix + 'title and description are game-owned resources')

  const localized: { path: string; text: { source: 'game' | 'platform'; key: string } }[] = []
  localizedTexts(manifest, 'manifest', localized)
  for (const { path, text } of localized) {
    if (text.source !== 'game') continue
    for (const locale of Object.keys(manifest.localization.locales)) {
      const resources = locales[locale]
      if (!resources) fail('missing_locale_resources', prefix + 'missing resources for locale ' + locale)
      if (typeof resources[text.key] !== 'string' || !resources[text.key])
        fail('missing_localized_text', prefix + path + ' has no ' + locale + ' resource for ' + JSON.stringify(text.key))
    }
  }

  return manifest
}

/** Select the locale resources used by a generated registry entry. */
export function cartridgeLocaleResources(manifest: CartridgeManifest, resources: CartridgeLocaleResources): CartridgeLocaleResources {
  return Object.fromEntries(Object.keys(manifest.localization.locales).map(locale => {
    const value = resources[locale]
    if (!value) fail('missing_locale_resources', manifest.id + ': missing resources for ' + locale)
    return [locale, value]
  }))
}

export interface RegistryValidationOptions {
  /** Runtime contract versions the host platform understands. */
  supportedRuntimeContractVersions?: readonly number[]
  /** The manifest schema version this host understands. */
  manifestVersion?: number
  /** The package format version this host understands. */
  packageFormatVersion?: number
}

export function validateCartridgeRegistry(
  entries: readonly GeneratedCartridge[],
  options: RegistryValidationOptions = {},
): void {
  const hostRuntime = options.supportedRuntimeContractVersions ?? supportedRuntimeContractVersions
  const hostManifest = options.manifestVersion ?? cartridgeManifestVersion
  const hostPackage = options.packageFormatVersion ?? cartridgePackageFormatVersion
  const ids = new Set<string>()
  const orders = new Set<number>()
  const themeClasses = new Set<string>()
  for (const entry of entries) {
    const { manifest } = entry
    validateCartridgeManifest(manifest, entry.locales, entry.packageDirectory)
    if (manifest.schemaVersion !== hostManifest)
      fail('incompatible_manifest_version', manifest.id + ': manifest version ' + manifest.schemaVersion + ' is not supported')
    if (!hostRuntime.includes(manifest.runtime.contractVersion))
      fail('incompatible_runtime_version', manifest.id + ': runtime contract version ' + manifest.runtime.contractVersion + ' is not supported')
    if (!manifest.runtime.supportedContractVersions.some(version => hostRuntime.includes(version)))
      fail('incompatible_runtime_version', manifest.id + ': no mutually supported runtime contract version')
    if (manifest.runtime.packageFormatVersion !== hostPackage)
      fail('incompatible_package_version', manifest.id + ': package format version ' + manifest.runtime.packageFormatVersion + ' is not supported')
    if (ids.has(manifest.id))
      fail('duplicate_cartridge', 'duplicate cartridge id ' + manifest.id)
    if (orders.has(manifest.order))
      fail('duplicate_cartridge_order', 'duplicate cartridge order ' + manifest.order)
    if (themeClasses.has(manifest.theme.className))
      fail('duplicate_cartridge_theme', 'duplicate cartridge theme class ' + manifest.theme.className)
    ids.add(manifest.id)
    orders.add(manifest.order)
    themeClasses.add(manifest.theme.className)
  }
}

/** A runtime mode set is valid only when the platform can host every mode. */
export function supportedRuntimeModes(modes: readonly RuntimeMode[]): readonly RuntimeMode[] {
  return runtimeModes.filter(mode => modes.includes(mode))
}


export interface CartridgeAdapterMetadata {
  id: string
  title: string
  description: string
  eReader: boolean
  input: readonly ('keyboard' | 'pointer' | 'touch')[]
  beta?: boolean
  packs: boolean
  contractVersion: number
}

/** Keep the executable adapter's shared metadata in step with its manifest. */
export function validateCartridgeAdapters(
  entries: readonly GeneratedCartridge[],
  adapters: ReadonlyMap<string, CartridgeAdapterMetadata>,
): void {
  const ids = new Set(entries.map(entry => entry.manifest.id))
  for (const id of adapters.keys()) {
    if (!ids.has(id)) fail('adapter_without_manifest', 'adapter ' + id + ' has no cartridge manifest')
  }
  for (const { manifest } of entries) {
    const adapter = adapters.get(manifest.id)
    if (!adapter) fail('adapter_missing', manifest.id + ': no executable adapter')
    if (adapter.id !== manifest.id) fail('adapter_metadata', manifest.id + ': adapter id does not match manifest')
    if (adapter.contractVersion !== gameContractVersion)
      fail('incompatible_game_contract', manifest.id + ': adapter contract version is not supported')
    if (adapter.title !== manifest.title.key)
      fail('adapter_metadata', manifest.id + ': adapter title differs from the manifest')
    if (adapter.description !== manifest.description.key)
      fail('adapter_metadata', manifest.id + ': adapter description differs from the manifest')
    if (adapter.eReader !== manifest.capabilities.optional.readerMode)
      fail('adapter_metadata', manifest.id + ': adapter eReader differs from the manifest readerMode capability')
    if (adapter.input.join(',') !== manifest.input.join(','))
      fail('adapter_metadata', manifest.id + ': adapter input modes differ from the manifest')
    if (Boolean(adapter.beta) !== Boolean(manifest.beta))
      fail('adapter_metadata', manifest.id + ': adapter beta status differs from the manifest')
    if (adapter.packs !== manifest.capabilities.optional.packs)
      fail('adapter_metadata', manifest.id + ': adapter pack support differs from the manifest packs capability')
  }
}
