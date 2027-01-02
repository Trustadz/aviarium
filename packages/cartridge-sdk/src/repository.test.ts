import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkGeneratedCartridges } from '../../../scripts/generate-cartridges.js'
import { dutch } from '../../../apps/web/src/messages.js'
import { architectureConfig } from './architecture-config.js'
import { repositoryBoundaryReport } from './boundary.js'
import { generatedCartridges } from './generated.js'
import type { CartridgeManifest, GeneratedCartridge } from './manifest.js'
import { themeTokenNames, requiredThemeTokenNames } from './manifest.js'
import { validateCartridgeManifest, validateCartridgeRegistry } from './validation.js'
import { builtInGameAdapters } from '../../../apps/server/src/cartridge-adapters.js'
import { apiMessages } from '../../../packages/game-sdk/src/api-messages.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const entries = generatedCartridges as unknown as GeneratedCartridge[]

function clone<T>(value: T): T {
  return structuredClone(value)
}

test('Library favourites are not declared as game preferences', () => {
  for (const [id, definition] of builtInGameAdapters) {
    const shape = (definition.preferences as { shape?: Record<string, unknown> } | undefined)?.shape ?? {}
    assert.ok(!Object.keys(shape).some(key => /^favorite/i.test(key)),
      id + ' still declares a game-owned favorite preference')
  }
})

test('the committed generated registry is current and validated', () => {
  assert.doesNotThrow(() => validateCartridgeRegistry(entries))
  assert.doesNotThrow(() => checkGeneratedCartridges(root))
})

test('the generated registration contains data only, no executable values or imports', () => {
  for (const path of ['packages/cartridge-sdk/src/generated.ts', 'packages/cartridge-sdk/src/generated-game-meta.ts']) {
    const source = readFileSync(join(root, path), 'utf8')
    const imports = source.split('\n').filter(line => line.startsWith('import'))
    assert.ok(imports.length >= 1)
    for (const line of imports) assert.match(line, /^import type /)
    assert.doesNotMatch(source, /function\s|=>\s*\{|\.map\(|\.filter\(/)
  }
  function walk(value: unknown) {
    if (typeof value === 'function') assert.fail('generated registry contains a function')
    if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  walk(entries)
})

test('declared CSS and adapter lists are real, narrow and match the manifests', () => {
  for (const files of Object.values(architectureConfig.allowedGameImporters)) {
    for (const file of files) assert.ok(existsSync(join(root, file)), 'missing adapter file ' + file)
  }
  for (const entry of entries) {
    const id = entry.manifest.id
    assert.deepEqual(architectureConfig.gameCss[id], entry.manifest.runtime.styles,
      id + ' runtime styles must be the declared game CSS boundary')
  }
})

test('game-owned labels resolve through game dictionaries, not the platform catalog', () => {
  const platform = new Set(Object.keys(dutch))
  const entriesById = new Map(entries.map(entry => [entry.manifest.id, entry]))
  for (const [id, definition] of builtInGameAdapters) {
    const entry = entriesById.get(id)
    assert.ok(entry, `${id} has no generated cartridge entry`)
    const gameKeys = new Set(Object.keys(entry.locales.en ?? {}))
    const label = (value: unknown, where: string) => {
      if (typeof value !== 'string' || !value) return
      assert.ok(platform.has(value) || gameKeys.has(value),
        `${id} ${where} label ${JSON.stringify(value)} is in neither the platform nor game dictionary`)
    }
    label(definition.meta.title, 'meta.title')
    label(definition.meta.description, 'meta.description')
    label(definition.scoring.label, 'scoring.label')
    for (const field of definition.generation?.options.fields ?? []) {
      label(field.label, 'generation.options.fields.label')
      for (const choice of field.choices) label(choice.label, 'generation.options.fields.choice')
    }
    for (const group of definition.challenge?.optionGroups ?? []) {
      label(group.label, 'challenge.optionGroups.label')
      for (const choice of group.choices) label(choice.label, 'challenge.optionGroups.choice')
    }
    for (const board of definition.leaderboard?.quickBoards ?? []) {
      label(board.meta.label, 'leaderboard.quickBoards.label')
      label(board.meta.variationLabel, 'leaderboard.quickBoards.variationLabel')
    }
    for (const pack of definition.packs?.builtIn ?? []) {
      const data = pack.data as { title?: string; description?: string;
        chapters?: { title?: string; description?: string; puzzles?: { title?: string }[] }[] }
      label(data.title, 'builtIn pack title')
      label(data.description, 'builtIn pack description')
      for (const chapter of data.chapters ?? []) {
        label(chapter.title, 'builtIn chapter title')
        label(chapter.description, 'builtIn chapter description')
        for (const puzzle of chapter.puzzles ?? []) label(puzzle.title, 'builtIn puzzle title')
      }
    }
  }
})

test('platform message keys do not name a game', () => {
  const titles = entries.map(entry => entry.manifest.title.key).filter(Boolean)
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  for (const key of Object.keys(dutch)) {
    for (const title of titles) {
      const pattern = new RegExp('(^|[^\\p{L}\\p{N}])' + escape(title) + '($|[^\\p{L}\\p{N}])', 'iu')
      assert.ok(!pattern.test(key), 'platform message names a game: ' + key)
    }
  }
})

test('manifest game-owned strings are not duplicated in the platform dictionary', () => {
  const platform = new Set(Object.keys(dutch))
  function walk(value: unknown, found: Set<string>) {
    if (Array.isArray(value)) { value.forEach(item => walk(item, found)); return }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (record.source === 'game' && typeof record.key === 'string') found.add(record.key)
    for (const item of Object.values(record)) walk(item, found)
  }
  for (const entry of entries) {
    const keys = new Set<string>()
    walk(entry.manifest, keys)
    for (const key of keys) assert.ok(!platform.has(key),
      entry.manifest.id + ' game-owned manifest string is in the platform dictionary: ' + key)
  }
})

test('game rule errors not owned by the platform have a game dictionary entry', () => {
  for (const entry of entries) {
    const directory = entry.packageDirectory
    assert.ok(directory, entry.manifest.id + ' has no package directory')
    const source = readdirSync(join(root, directory, 'src'), { recursive: true, encoding: 'utf8' })
      .filter(name => /\.(?:ts|tsx)$/.test(name) && !name.includes('.test.'))
      .map(name => readFileSync(join(root, directory, 'src', name), 'utf8'))
      .join('\n')
    for (const match of source.matchAll(/GameRuleError\(\s*['"]([^'"]+)['"]/g)) {
      const code = match[1]!
      assert.ok(Object.prototype.hasOwnProperty.call(apiMessages, code) ||
        Object.prototype.hasOwnProperty.call(entry.locales.en ?? {}, code),
        `${entry.manifest.id} GameRuleError code ${code} is not in the platform API catalog or its game dictionary`)
    }
  }
})

test('Docker installs every workspace manifest without naming a game', () => {
  const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8')
  assert.match(dockerfile, /^# syntax=docker\/dockerfile:1\n/)
  assert.match(dockerfile, /COPY --parents[^\n]*apps\/\*\/package\.json[^\n]*packages\/\*\/package\.json/)
  for (const directory of Object.keys(architectureConfig.gamePackages)) {
    assert.ok(!dockerfile.includes('packages/' + directory + '/'), 'Dockerfile names game package ' + directory)
  }
})

test('game-specific dependencies are owned by their game package', () => {
  const rootPackage = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
  const sudokuPackage = JSON.parse(readFileSync(join(root, 'packages/sudoku/package.json'), 'utf8')) as { dependencies?: Record<string, string> }
  assert.equal(rootPackage.dependencies?.['sudoku-core'], undefined)
  assert.ok(sudokuPackage.dependencies?.['sudoku-core'])
  for (const directory of readdirSync(join(root, 'packages'))) {
    const packagePath = join(root, 'packages', directory, 'package.json')
    if (!existsSync(packagePath)) continue
    const manifest = JSON.parse(readFileSync(packagePath, 'utf8')) as { dependencies?: Record<string, string> }
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      assert.equal(rootPackage.dependencies?.[dependency], undefined,
        directory + ' dependency ' + dependency + ' is also declared by the platform root')
    }
  }
})

test('game artwork and runtime resources stay inside their package', () => {
  for (const entry of entries) {
    const directory = entry.packageDirectory
    assert.ok(directory, entry.manifest.id + ' has no package directory')
    for (const path of Object.values(entry.manifest.artwork)) {
      if (path) assert.ok(path.startsWith(directory + '/'), entry.manifest.id + ' artwork leaves its package: ' + path)
    }
    for (const resource of entry.manifest.runtime.resources) {
      assert.ok(resource.path.startsWith(directory + '/'), entry.manifest.id + ' resource leaves its package: ' + resource.path)
    }
    const definition = builtInGameAdapters.get(entry.manifest.id)
    for (const pack of definition?.packs?.builtIn ?? []) {
      for (const path of [pack.coverFile, ...Object.values(pack.chapterCoverFiles ?? {})]) {
        if (!path) continue
        assert.ok(path.startsWith(directory + '/'), entry.manifest.id + ' pack art leaves its package: ' + path)
        assert.ok(existsSync(join(root, path)), entry.manifest.id + ' pack art is missing: ' + path)
      }
    }
  }
})

test('every local import resolves and the platform/game dependency boundary holds', () => {
  const report = repositoryBoundaryReport(root, architectureConfig)
  const messages = report.violations.map(violation => violation.rule + ' ' + violation.file + ': ' + violation.message)
  assert.deepEqual(report.violations, [], messages.join('\n'))
  assert.ok(report.files > 100)
  assert.ok(report.edges > 500)
})

test('runtime gameplay surfaces use the shared gameplay header and page shell', () => {
  for (const [id, directory] of Object.entries(architectureConfig.gameRuntimePackages ?? {})) {
    const source = readdirSync(join(root, directory), { recursive: true })
      .filter(name => /\.(?:tsx?|jsx?)$/.test(String(name)))
      .map(name => readFileSync(join(root, directory, String(name)), 'utf8'))
      .join('\n')
    assert.match(source, /\bGameplayHeader\b/, id + ' runtime gameplay must use the shared header')
    assert.match(source, /cds-gameplay-page/, id + ' runtime gameplay must use the shared page shell')
  }
  const designSystem = readFileSync(join(root, 'packages/cartridge-design-system/src/design-system.css'), 'utf8')
  assert.match(designSystem, /\.cds-gameplay-header\b/)
  assert.match(designSystem, /\.cds-gameplay-page\b/)
})

test('strategic hint panels are platform-owned; runtimes cannot render or style one', () => {
  const panelPattern = /StrategicHintPanel|cds-hint-panel|cds-hint-nav|cds-hint-dots|cds-hint-ring|cds-hint-icon|hintArea/
  for (const [id, directory] of Object.entries(architectureConfig.gameRuntimePackages ?? {})) {
    const files = readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })
      .filter(name => /\.(?:tsx?|jsx?|css)$/.test(name))
    let usesTrigger = false
    for (const file of files) {
      const source = readFileSync(join(root, directory, file), 'utf8')
      assert.doesNotMatch(source, panelPattern, id + ' runtime must not render or style the platform hint panel (' + file + ')')
      if (/StrategicHintTrigger/.test(source)) usesTrigger = true
      if (/client\.hint\(/.test(source)) {
        assert.match(source, /playAreaTop/, id + ' hint state must report where playable content begins')
      }
    }
    // Every game that offers strategic hints uses the typed platform protocol,
    // not a private in-runtime panel. Sokoban has no strategic hints.
    if (usesTrigger) {
      const all = files.map(file => readFileSync(join(root, directory, file), 'utf8')).join('\n')
      assert.match(all, /client\.hint\(/, id + ' hint trigger must publish platform hint state')
      assert.match(all, /onHintAction/, id + ' hint trigger must handle platform hint actions')
      assert.match(all, /hintAction\(/, id + ' runtime must expose a hint action handler')
    }
  }
  // The shared design system keeps only the game-placed trigger; the panel is
  // Aviarium's own presentation, mounted by the player shell.
  const designIndex = readFileSync(join(root, 'packages/cartridge-design-system/src/index.ts'), 'utf8')
  const designCss = readFileSync(join(root, 'packages/cartridge-design-system/src/design-system.css'), 'utf8')
  const designHint = readFileSync(join(root, 'packages/cartridge-design-system/src/StrategicHint.tsx'), 'utf8')
  assert.doesNotMatch(designIndex, /StrategicHintPanel/, 'the design system must not export the removed panel')
  assert.doesNotMatch(designCss, /\.cds-hint-panel\b/, 'the design system must not style the platform hint panel')
  assert.doesNotMatch(designHint, /StrategicHintPanel|cds-hint-panel/, 'the shared hint module must only provide the trigger')
  const player = readFileSync(join(root, 'apps/web/src/CartridgePlayer.tsx'), 'utf8')
  const platformPanel = readFileSync(join(root, 'apps/web/src/PlatformHintPanel.tsx'), 'utf8')
  const platformCss = readFileSync(join(root, 'apps/web/src/platform-hint.css'), 'utf8')
  assert.match(player, /PlatformHintPanel/, 'the player shell must render the platform hint panel')
  assert.match(player, /platform-hint\.css/, 'the player shell must style the platform hint panel')
  assert.match(platformPanel, /platform-hint-panel/, 'the platform hint panel must be platform-rendered')
  assert.match(platformCss, /\.cds-hint-panel\b/, 'the platform owns hint panel styling')
})

function checkGuideDemoSources(manifest: CartridgeManifest): void {
  const demos = manifest.guide.demos ?? []
  // Written instructions require no demo source. Only a declared interactive
  // demonstration needs a game-owned implementation.
  if (!demos.length) return
  const runtimeDirectory = manifest.runtime.entry.match(/^(packages\/[^/]+\/runtime\/)/)?.[1]
  assert.ok(runtimeDirectory, 'missing guide demo mapping for ' + manifest.id)
  const files = readdirSync(join(root, runtimeDirectory), { recursive: true, encoding: 'utf8' })
    .filter(name => /\.(?:tsx?|jsx?)$/.test(name))
  let source: string | undefined
  for (const file of files) {
    const candidate = readFileSync(join(root, runtimeDirectory, file), 'utf8')
    if (/export const guideDemoContent\b/.test(candidate)) { source = candidate; break }
  }
  assert.ok(source, 'missing guide demo mapping for ' + manifest.id)
  const match = source.match(/export const guideDemoContent[^=]*= \{([\s\S]*?)\n\}/)
  assert.ok(match, runtimeDirectory + 'entry does not export guideDemoContent')
  const keys = new Set<string>()
  const pattern = /(?:^|\n)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/g
  for (const key of match[1].matchAll(pattern)) keys.add(key[1] ?? key[2] ?? key[3]!)
  assert.deepEqual([...keys].sort(), [...demos].sort(),
    manifest.id + ' guide demos and guideDemoContent differ')
}

test('every declared guide demo resolves to a game-owned implementation', () => {
  for (const entry of entries) checkGuideDemoSources(entry.manifest)
})

test('declared beta pack IDs are built-in packs of their own game', () => {
  let declared = 0
  for (const entry of entries) {
    for (const packId of entry.manifest.betaPacks ?? []) {
      declared += 1
      const definition = builtInGameAdapters.get(entry.manifest.id)
      assert.ok(definition, entry.manifest.id + ' has no server game definition')
      const pack = definition.packs!.builtIn.find(item => item.id === packId)
      assert.ok(pack, entry.manifest.id + ' beta pack ' + packId + ' is not a built-in pack')
      assert.equal(pack.data.game, entry.manifest.id,
        entry.manifest.id + ' beta pack ' + packId + ' belongs to another game')
    }
  }
  assert.ok(declared > 0, 'the Nonograms beta pack declaration is covered')
  const nonograms = entries.find(entry => entry.manifest.id === 'nonograms')!
  assert.equal(nonograms.manifest.beta, undefined, 'Nonograms remains a stable game')
  assert.deepEqual(nonograms.manifest.betaPacks, ['nonograms-color-aviary'])
})

test('written-only games need no guide demo source mapping or runtime mode', () => {
  const entry = clone(entries.find(candidate => candidate.manifest.id === '2048')!)
  for (const section of entry.manifest.guide.sections) delete section.demo
  delete entry.manifest.guide.demos
  entry.manifest.runtime.modes = entry.manifest.runtime.modes.filter(mode => mode !== 'guide-demo')
  ;(entry.manifest as unknown as Record<string, unknown>).id = 'written-guide-only'

  assert.doesNotThrow(() => validateCartridgeManifest(entry.manifest, entry.locales, 'packages/game-2048'))
  assert.doesNotThrow(() => checkGuideDemoSources(entry.manifest))
})

test('declared guide demos need a matching game-owned implementation', () => {
  const entry = clone(entries.find(candidate => candidate.manifest.id === '2048')!)
  entry.manifest.guide.demos = ['missing']
  entry.manifest.guide.sections[0]!.demo = 'missing'
  assert.doesNotThrow(() => validateCartridgeManifest(entry.manifest, entry.locales, 'packages/game-2048'))
  assert.throws(() => checkGuideDemoSources(entry.manifest), /guide demos and .* differ/)

  const unmapped = clone(entries.find(candidate => candidate.manifest.id === 'tap-three')!)
  unmapped.manifest.guide.demos = ['example']
  unmapped.manifest.guide.sections[0]!.demo = 'example'
  unmapped.manifest.runtime.modes.push('guide-demo')
  assert.doesNotThrow(() => validateCartridgeManifest(unmapped.manifest, unmapped.locales, 'packages/game-tap-three'))
  assert.throws(() => checkGuideDemoSources(unmapped.manifest), /missing guide demo mapping/)
})

function cssThemeBlocks(files: readonly string[]): { selector: string; declarations: Map<string, string> }[] {
  const blocks: { selector: string; declarations: Map<string, string> }[] = []
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = match[1].trim()
      const declarations = new Map<string, string>()
      for (const declaration of match[2].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
        declarations.set(declaration[1], declaration[2].trim())
      }
      if (declarations.size) blocks.push({ selector, declarations })
    }
  }
  return blocks
}

function cssThemeTokens(): { selector: string; declarations: Map<string, string> }[] {
  return cssThemeBlocks(readdirSync(join(root, 'apps/web/src'))
    .filter(name => name.endsWith('.css')).map(name => 'apps/web/src/' + name))
}

function isReaderSelector(selector: string) {
  return selector.replace(/:not\(\.reader\)/g, '').includes('reader')
}

const themeCssName: Record<string, string> = {
  surface: 'surface', text: 'text', muted: 'muted', accent: 'accent', accentStrong: 'accent-strong',
  buttonText: 'button-text', tint: 'tint', border: 'border', errorBackground: 'error-background',
  errorText: 'error-text', feedback: 'feedback',
}

function assertThemeTokens(id: string, blocks: readonly { selector: string; declarations: Map<string, string> }[],
  declarations: Map<string, string>, className: string, palette: Record<string, Record<string, string>>,
  checkGamePage = false) {
  for (const mode of ['light', 'dark'] as const) {
    const matching = blocks.filter(block => block.selector.includes('.' + className) &&
      !isReaderSelector(block.selector) &&
      (mode === 'dark' ? block.selector.includes('data-theme=dark') : !block.selector.includes('data-theme=dark')))
    const scoped = new Map<string, string>(declarations)
    for (const block of matching) for (const [key, value] of block.declarations) scoped.set(key, value)
    const expected = palette[mode]!
    for (const token of themeTokenNames) {
      const css = themeCssName[token]!
      const declared = matching.map(block => block.declarations.get(css)).find(value => value !== undefined)
      if (declared === undefined && !(requiredThemeTokenNames as readonly string[]).includes(token)) continue
      const resolved = declared === undefined ? undefined : resolveCssColours(declared, scoped)
      assert.equal(resolved, expected[token],
        id + ' ' + mode + ' theme token ' + token + ' drifted from CSS')
      assert.doesNotMatch(String(expected[token]), /var\(/,
        id + ' ' + mode + ' theme token ' + token + ' must be a concrete colour for platform surfaces')
    }
    if (checkGamePage) {
      const declared = matching.map(block => block.declarations.get('game-page')).find(value => value !== undefined)
      const resolved = declared === undefined ? undefined : resolveCssColours(declared, scoped)
      assert.equal(resolved, expected.surface,
        id + ' ' + mode + ' game-page theme token must match the manifest surface')
    }
  }
}

function resolveCssColours(value: string, declarations: ReadonlyMap<string, string>, seen = new Set<string>()): string {
  return value.replace(/var\((--[a-z0-9-]+)(?:,[^)]*)?\)/gi, (match, name: string) => {
    if (seen.has(name)) return match
    const next = declarations.get(name.slice(2))
    return next === undefined ? match : resolveCssColours(next, declarations, new Set([...seen, name]))
  })
}

test('manifest theme palette tokens match the platform CSS that renders them', () => {
  const blocks = cssThemeTokens()
  const platformDeclarations = new Map<string, string>()
  for (const block of blocks.filter(block => block.selector === ':root' || block.selector === '.app'))
    for (const [key, value] of block.declarations) platformDeclarations.set(key, value)
  for (const entry of entries) {
    assertThemeTokens(entry.manifest.id, blocks, platformDeclarations, entry.manifest.theme.className,
      entry.manifest.theme.palette as unknown as Record<string, Record<string, string>>,
      entry.manifest.runtime.entry.startsWith('packages/'))
  }
})

test('runtime cartridge CSS matches the declared manifest theme tokens', () => {
  for (const entry of entries) {
    if (!entry.manifest.runtime.entry.startsWith('packages/')) continue
    const blocks = cssThemeBlocks(entry.manifest.runtime.styles)
    assertThemeTokens(entry.manifest.id, blocks, new Map(), entry.manifest.theme.className,
      entry.manifest.theme.palette as unknown as Record<string, Record<string, string>>)
  }
})

test('platform modules do not branch on game ids', () => {
  const ignored = new Set([...Object.values(architectureConfig.allowedGameImporters).flat(),
    ...architectureConfig.compatibilityModules])
  const ids = Object.keys(architectureConfig.gamePackages).filter(id => id !== 'game-fixture')
    .map(directory => architectureConfig.gamePackages[directory])
  const quote = "['" + '"' + "]"
  const pattern = new RegExp(quote + '(' + ids.join('|') + ')' + quote)
  const files: string[] = []
  for (const directory of ['apps/web/src', 'apps/server/src']) {
    for (const file of readdirSync(join(root, directory), { recursive: true, encoding: 'utf8' })) {
      const relativePath = directory + '/' + file.replaceAll('\\', '/')
      if (!relativePath.endsWith('.ts') && !relativePath.endsWith('.tsx')) continue
      if (relativePath.includes('.test.') || relativePath.startsWith('apps/web/src/art/')) continue
      if (ignored.has(relativePath)) continue
      files.push(relativePath)
    }
  }
  const violations = files.filter(file => pattern.test(readFileSync(join(root, file), 'utf8')))
  assert.deepEqual(violations, [], 'game-id branch in a generic platform module: ' + violations.join(', '))
})

test('game and platform localization references resolve and stay in their owner', () => {
  const gameKeys = new Set<string>()
  const platformKeys = new Set<string>()
  function walk(value: unknown, id: string) {
    if (Array.isArray(value)) {
      value.forEach(item => walk(item, id))
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if ((record.source === 'game' || record.source === 'platform') && typeof record.key === 'string' &&
        Object.keys(record).length === 2) {
      if (record.source === 'game') gameKeys.add(record.key)
      else {
        platformKeys.add(record.key)
        assert.ok(Object.hasOwn(dutch, record.key), id + ' platform localization key is missing: ' + record.key)
      }
      return
    }
    Object.values(record).forEach(child => walk(child, id))
  }
  for (const entry of entries) walk(entry.manifest, entry.manifest.id)
  // A game-owned key must not remain duplicated in the platform catalog.
  for (const key of gameKeys) {
    assert.ok(!Object.hasOwn(dutch, key), 'game-owned key is duplicated in platform messages: ' + key)
  }
  assert.ok(platformKeys.size > 0)
})

test('CI verification runs the cartridge contract and architecture checks as mandatory steps', () => {
  const workflow = readFileSync(join(root, '.github/workflows/verify.yml'), 'utf8')
  assert.match(workflow, /npm run cartridges:check/)
  assert.match(workflow, /npm run architecture:check/)
  assert.match(workflow, /npm run typecheck && npm test && npm run build/)
  const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
  assert.match(packageJson.scripts.build, /npm run cartridges:check/)
  assert.match(packageJson.scripts.test, /packages\/\*\/src\/\*\.test\.ts/)
})
