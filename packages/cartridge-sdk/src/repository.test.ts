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
import { validateCartridgeRegistry } from './validation.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const entries = generatedCartridges as unknown as GeneratedCartridge[]

const adapterSources: Record<string, { file: string; demos: string }> = {
  sudoku: { file: 'apps/web/src/sudoku-web.tsx', demos: 'sudokuDemos' },
  nonograms: { file: 'apps/web/src/nonograms-web.tsx', demos: 'nonogramsDemos' },
  '2048': { file: 'apps/web/src/twenty48-web.tsx', demos: 'twenty48Demos' },
  zip: { file: 'apps/web/src/zip-web.tsx', demos: 'zipDemos' },
  minesweeper: { file: 'apps/web/src/minesweeper-web.tsx', demos: 'minesweeperDemos' },
  sokoban: { file: 'apps/web/src/sokoban-web.tsx', demos: 'sokobanDemos' },
}


/**
 * Frozen Phase 1 legacy integration exceptions. Shrinking these lists is the
 * expected migration work. Expanding them requires product-owner approval and
 * an intentional update here; the test fails if the configuration drifts.
 */
const frozenGameUiFiles = {
  "2048": [
    "apps/web/src/Twenty48.tsx",
    "apps/web/src/Twenty48Board.tsx",
    "apps/web/src/Twenty48Guide.tsx",
    "apps/web/src/twenty48-web.tsx"
  ],
  "sudoku": [
    "apps/web/src/Grid.tsx",
    "apps/web/src/HintDrawer.tsx",
    "apps/web/src/Player.tsx",
    "apps/web/src/SudokuGuide.tsx",
    "apps/web/src/SudokuMenu.tsx",
    "apps/web/src/quick-play-worker.ts",
    "apps/web/src/quick-play.ts",
    "apps/web/src/sudoku-completion.ts",
    "apps/web/src/sudoku-copy.ts",
    "apps/web/src/sudoku-web.tsx"
  ],
  "nonograms": [
    "apps/web/src/NonogramGuide.tsx",
    "apps/web/src/NonogramHintDrawer.tsx",
    "apps/web/src/Nonograms.tsx",
    "apps/web/src/nonogram-color.ts",
    "apps/web/src/nonogram-quick-worker.ts",
    "apps/web/src/nonograms-web.tsx"
  ],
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
  ],
  "sokoban": [
    "apps/web/src/Sokoban.tsx",
    "apps/web/src/SokobanArt.tsx",
    "apps/web/src/SokobanBoard.tsx",
    "apps/web/src/SokobanGuide.tsx",
    "apps/web/src/SokobanSprite.tsx",
    "apps/web/src/SokobanTerrain.tsx",
    "apps/web/src/sokoban-web.tsx"
  ]
}

const frozenAllowedGameImporters = {
  "2048": [
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
    "apps/server/src/cartridge-adapters.ts"
  ],
  "sudoku": [
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
    "apps/server/src/cartridge-adapters.ts"
  ],
  "nonograms": [
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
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
    "apps/web/src/registry.ts",
    "apps/web/src/cartridge-definitions.ts",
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
  const source = readFileSync(join(root, 'packages/cartridge-sdk/src/generated.ts'), 'utf8')
  const imports = source.split('\n').filter(line => line.startsWith('import'))
  assert.equal(imports.length, 1)
  assert.match(imports[0], /^import type /)
  assert.doesNotMatch(source, /function\s|=>\s*\{|\.map\(|\.filter\(/)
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

test('every guide demo reference resolves to an exported adapter component', () => {
  for (const entry of entries) {
    const manifest = entry.manifest
    const adapter = adapterSources[manifest.id]
    assert.ok(adapter, 'missing adapter mapping for ' + manifest.id)
    const source = readFileSync(join(root, adapter.file), 'utf8')
    const match = source.match(new RegExp('export const ' + adapter.demos + ' = \\{([\\s\\S]*?)\\} as const'))
    assert.ok(match, adapter.file + ' does not export ' + adapter.demos)
    const keys = new Set<string>()
    for (const key of match[1].matchAll(/(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*:/g)) {
      keys.add(key[1] ?? key[2] ?? key[3]!)
    }
    assert.deepEqual([...keys].sort(), [...(manifest.guide?.demos ?? [])].sort(),
      manifest.id + ' guide demos and adapter components differ')
  }
})

function cssThemeTokens(): { selector: string; declarations: Map<string, string> }[] {
  const directory = join(root, 'apps/web/src')
  const blocks: { selector: string; declarations: Map<string, string> }[] = []
  for (const file of readdirSync(directory).filter(name => name.endsWith('.css'))) {
    const source = readFileSync(join(directory, file), 'utf8')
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
  const cssName: Record<string, string> = {
    surface: 'surface', text: 'text', muted: 'muted', accent: 'accent', accentStrong: 'accent-strong',
    buttonText: 'button-text', tint: 'tint', border: 'border', errorBackground: 'error-background',
    errorText: 'error-text', feedback: 'feedback',
  }
  for (const entry of entries) {
    const { className, palette } = entry.manifest.theme
    for (const mode of ['light', 'dark'] as const) {
      const matching = blocks.filter(block => block.selector.includes('.' + className) &&
        !block.selector.includes('reader') &&
        (mode === 'dark' ? block.selector.includes('data-theme=dark') : !block.selector.includes('data-theme=dark')))
      const declarations = new Map<string, string>(platformDeclarations)
      for (const block of matching) for (const [key, value] of block.declarations) declarations.set(key, value)
      const expected = palette[mode] as Record<string, string>
      for (const token of themeTokenNames) {
        const css = cssName[token]
        const declared = matching.map(block => block.declarations.get(css)).find(value => value !== undefined)
        if (declared === undefined && !(requiredThemeTokenNames as readonly string[]).includes(token)) continue
        const resolved = declared === undefined ? undefined : resolveCssColours(declared, declarations)
        assert.equal(resolved, expected[token],
          entry.manifest.id + ' ' + mode + ' theme token ' + token + ' drifted from CSS')
        assert.doesNotMatch(String(expected[token]), /var\(/,
          entry.manifest.id + ' ' + mode + ' theme token ' + token + ' must be a concrete colour for platform surfaces')
      }
    }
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
