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

const root = fileURLToPath(new URL('../../../', import.meta.url))
const entries = generatedCartridges as unknown as GeneratedCartridge[]

function clone<T>(value: T): T {
  return structuredClone(value)
}

const adapterSources: Record<string, { file: string; demos: string }> = {
  zip: { file: 'apps/web/src/zip-web.tsx', demos: 'zipDemos' },
  minesweeper: { file: 'apps/web/src/minesweeper-web.tsx', demos: 'minesweeperDemos' },
}

const runtimeDemoSources: Record<string, { file: string; demos: string }> = {
  sudoku: { file: 'packages/sudoku/runtime/RuntimeSudokuGuide.tsx', demos: 'guideDemoContent' },
  '2048': { file: 'packages/game-2048/runtime/RuntimeTwenty48Guide.tsx', demos: 'guideDemoContent' },
  nonograms: { file: 'packages/nonograms/runtime/RuntimeNonogramsGuide.tsx', demos: 'guideDemoContent' },
  sokoban: { file: 'packages/game-sokoban/runtime/helpers.ts', demos: 'guideDemoContent' },
}


/**
 * Frozen Phase 1 legacy integration exceptions. Shrinking these lists is the
 * expected migration work. Expanding them requires product-owner approval and
 * an intentional update here; the test fails if the configuration drifts.
 */
const frozenGameUiFiles = {
  "2048": [],
  "sudoku": [],
  "nonograms": [],
  "zip": [
    "apps/web/src/Zip.tsx",
    "apps/web/src/ZipBoard.tsx",
    "apps/web/src/ZipGuide.tsx",
    "apps/web/src/zip-client.ts",
    "apps/web/src/zip-web.tsx"
  ],
  "minesweeper": [
    "apps/web/src/Minesweeper.tsx",
    "apps/web/src/MinesweeperBoard.tsx",
    "apps/web/src/MinesweeperGuide.tsx",
    "apps/web/src/MinesweeperMinimap.tsx",
    "apps/web/src/minesweeper-web.tsx"
  ]
}

const frozenAllowedGameImporters = {
  "2048": [
    "apps/server/src/cartridge-adapters.ts"
  ],
  "sudoku": [
    "apps/server/src/cartridge-adapters.ts"
  ],
  "nonograms": [
    "apps/server/src/cartridge-adapters.ts",
    "apps/server/src/nonogram-boards.ts"
  ],
  "zip": [
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
    "apps/server/src/cartridge-adapters.ts"
  ],
  "minesweeper": [
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
    "apps/server/src/cartridge-adapters.ts"
  ],
  "sokoban": [
    "apps/server/src/cartridge-adapters.ts"
  ]
}

const frozenPlatformGameIdBranchExceptions = [
  'apps/web/src/LibraryHero.tsx',
  'apps/web/src/main.tsx',
  'apps/web/src/seed-pool.ts',
] as const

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

test('declared game UI, CSS and adapter lists are real, narrow and match the manifests', () => {
  for (const files of Object.values(architectureConfig.gameUiFiles)) {
    for (const file of files) assert.ok(existsSync(join(root, file)), 'missing game UI file ' + file)
  }
  for (const files of Object.values(architectureConfig.allowedGameImporters)) {
    for (const file of files) assert.ok(existsSync(join(root, file)), 'missing adapter file ' + file)
  }
  for (const entry of entries) {
    const id = entry.manifest.id
    assert.deepEqual(architectureConfig.gameCss[id], entry.manifest.runtime.styles,
      id + ' runtime styles must be the declared game CSS boundary')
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
  const adapter = adapterSources[manifest.id]
  const runtime = runtimeDemoSources[manifest.id]
  assert.ok(adapter || runtime, 'missing guide demo mapping for ' + manifest.id)
  const mapping = adapter ?? runtime!
  const source = readFileSync(join(root, mapping.file), 'utf8')
  const match = source.match(runtime
    ? new RegExp('export const ' + mapping.demos + '[^=]*= \\{([\\s\\S]*?)\\n\\}')
    : new RegExp('export const ' + mapping.demos + ' = \\{([\\s\\S]*?)\\} as const'))
  assert.ok(match, mapping.file + ' does not export ' + mapping.demos)
  const keys = new Set<string>()
  const pattern = runtime
    ? /(?:^|\n)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/g
    : /(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/g
  for (const key of match[1].matchAll(pattern)) {
    keys.add(key[1] ?? key[2] ?? key[3]!)
  }
  assert.deepEqual([...keys].sort(), [...demos].sort(),
    manifest.id + ' guide demos and ' + mapping.demos + ' differ')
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
      const pack = definition.packs.builtIn.find(item => item.id === packId)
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

  assert.doesNotThrow(() => validateCartridgeManifest(entry.manifest, entry.locales))
  assert.doesNotThrow(() => checkGuideDemoSources(entry.manifest))
})

test('declared guide demos need a matching game-owned implementation', () => {
  const entry = clone(entries.find(candidate => candidate.manifest.id === '2048')!)
  entry.manifest.guide.demos = ['missing']
  entry.manifest.guide.sections[0]!.demo = 'missing'
  assert.doesNotThrow(() => validateCartridgeManifest(entry.manifest, entry.locales))
  assert.throws(() => checkGuideDemoSources(entry.manifest), /guide demos and .* differ/)

  const unmapped = clone(entry.manifest)
  ;(unmapped as unknown as Record<string, unknown>).id = 'unmapped-guide-demo'
  assert.doesNotThrow(() => validateCartridgeManifest(unmapped, entry.locales))
  assert.throws(() => checkGuideDemoSources(unmapped), /missing guide demo mapping/)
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

test('each manifest omits capabilities that its games do not offer', () => {
  const byId = new Map(entries.map(entry => [entry.manifest.id, entry.manifest]))
  const expected = (id: string): Partial<CartridgeManifest['capabilities']['optional']> => {
    switch (id) {
      case 'sudoku': return { reset: true, seedSharing: true, playSeed: true, hints: 'strategic', packs: true }
      case 'nonograms': return { reset: true, seedSharing: true, playSeed: true, hints: 'strategic', packs: true }
      case '2048': return { reset: false, seedSharing: false, playSeed: false, hints: 'none', milestones: true, packs: false }
      case 'zip': return { reset: true, seedSharing: true, playSeed: true, hints: 'next-step', packs: false }
      case 'minesweeper': return { reset: false, seedSharing: true, playSeed: true, hints: 'none', packs: false }
      case 'sokoban': return { reset: true, seedSharing: true, playSeed: true, hints: 'none', packs: false }
      default: return {}
    }
  }
  for (const entry of entries) {
    const capabilities = entry.manifest.capabilities.optional
    for (const [key, value] of Object.entries(expected(entry.manifest.id))) {
      assert.equal(capabilities[key as keyof typeof capabilities], value, entry.manifest.id + ' ' + key)
    }
  }
  assert.ok(byId.get('2048'))
})

test('platform modules do not branch on game ids', () => {
  const exceptions = new Map([
    ['apps/web/src/LibraryHero.tsx', 'marketing announcements and a homepage pack cover'],
    ['apps/web/src/main.tsx', 'legacy compact seed-share layout, to remove with the player shell'],
    ['apps/web/src/seed-pool.ts', 'legacy per-game cache floor, to remove with the shared seed pool migration'],
  ])
  const ignored = new Set([
    ...Object.values(architectureConfig.gameUiFiles).flat(),
    ...Object.values(architectureConfig.allowedGameImporters).flat(),
  ])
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
  const violations = files.filter(file => {
    if (exceptions.has(file)) return false
    return pattern.test(readFileSync(join(root, file), 'utf8'))
  })
  assert.deepEqual(violations, [], 'game-id branch in a generic platform module: ' + violations.join(', '))
  assert.deepEqual([...exceptions.keys()].sort(), [...frozenPlatformGameIdBranchExceptions].sort())
  for (const file of exceptions.keys()) {
    assert.ok(pattern.test(readFileSync(join(root, file), 'utf8')),
      'stale exception: ' + file + ' no longer contains a game-id branch')
  }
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

test('explicit legacy architecture exceptions are frozen and cannot expand silently', () => {
  assert.deepEqual(architectureConfig.gameUiFiles, frozenGameUiFiles)
  assert.deepEqual(architectureConfig.allowedGameImporters, frozenAllowedGameImporters)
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
