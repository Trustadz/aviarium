import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { generateCartridges } from '../../../scripts/generate-cartridges.js'
import type { GeneratedGameMetadata } from './game-meta.js'
import { generatedGameMetadata } from './generated-game-meta.js'
import { validateCartridgeAdapters, validateCartridgeRegistry } from './validation.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))

function temporaryRoot(): string {
  const directory = mkdtempSync(join(tmpdir(), 'aviarium-cartridge-generator-'))
  mkdirSync(join(directory, 'packages'), { recursive: true })
  return directory
}

test('an empty package root produces a valid empty cartridge registry', () => {
  const directory = temporaryRoot()
  try {
    const result = generateCartridges(directory)
    assert.deepEqual(result.entries, [])
    assert.match(result.source, /generatedCartridges = \[\]/)
    assert.match(result.metadataSource, /generatedGameMetadata = \{\}/)
    validateCartridgeRegistry([])
    validateCartridgeAdapters([], new Map())
    assert.throws(() => validateCartridgeAdapters([], new Map([['ghost', {} as never]])),
      /no cartridge manifest/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('build-time discovery finds every manifest in stable order', () => {
  const result = generateCartridges(root)
  assert.deepEqual(result.entries.map(entry => entry.manifest.id), ['sudoku', 'nonograms', '2048', 'zip', 'minesweeper', 'sokoban', 'tap-three'])
  assert.match(result.source, /generatedCartridges/)
})

test('build-time validation rejects a manifest with a missing asset', () => {
  const directory = temporaryRoot()
  try {
    const packageDirectory = join(directory, 'packages/sudoku')
    mkdirSync(packageDirectory, { recursive: true })
    cpSync(join(root, 'packages/sudoku/cartridge.manifest.json'), join(packageDirectory, 'cartridge.manifest.json'))
    cpSync(join(root, 'packages/sudoku/locales'), join(packageDirectory, 'locales'), { recursive: true })
    assert.throws(() => generateCartridges(directory), /missing artwork\.mascot packages\/sudoku\/art/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('build-time validation rejects missing How to Play content', () => {
  const directory = temporaryRoot()
  try {
    const packageDirectory = join(directory, 'packages/sudoku')
    mkdirSync(packageDirectory, { recursive: true })
    const manifest = JSON.parse(readFileSync(join(root, 'packages/sudoku/cartridge.manifest.json'), 'utf8'))
    delete manifest.guide
    writeFileSync(join(packageDirectory, 'cartridge.manifest.json'), JSON.stringify(manifest))
    cpSync(join(root, 'packages/sudoku/locales'), join(packageDirectory, 'locales'), { recursive: true })
    assert.throws(() => generateCartridges(directory), /guide/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('build-time validation rejects unused guide demos', () => {
  const directory = temporaryRoot()
  try {
    const packageDirectory = join(directory, 'packages/sudoku')
    mkdirSync(packageDirectory, { recursive: true })
    const manifest = JSON.parse(readFileSync(join(root, 'packages/sudoku/cartridge.manifest.json'), 'utf8'))
    manifest.guide.demos = [...manifest.guide.demos, 'unused-demo']
    writeFileSync(join(packageDirectory, 'cartridge.manifest.json'), JSON.stringify(manifest))
    cpSync(join(root, 'packages/sudoku/locales'), join(packageDirectory, 'locales'), { recursive: true })
    assert.throws(() => generateCartridges(directory), /unused demo unused-demo/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})


test('generated game metadata exposes ordered rating tiers for pool games', () => {
  const metadata: Record<string, GeneratedGameMetadata> = generatedGameMetadata
  assert.deepEqual(metadata.zip?.generation?.tiers,
    ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'])
  assert.equal(metadata.sudoku?.generation?.tiers, undefined)
})
