import type { BoundaryConfig } from './boundary.js'
import { generatedCartridges } from './generated.js'
import type { GeneratedCartridge } from './manifest.js'

const serverAdapter = 'apps/server/src/cartridge-adapters.ts'

/** Data-compatibility importers that are not ordinary game registration. */
const compatibilityImporters: Readonly<Record<string, readonly string[]>> = {
  nonograms: ['apps/server/src/compat/nonogram-boards-v1.ts'],
}

/** Non-manifest test packages are classified as game logic too. */
const testPackageDirectories: Readonly<Record<string, string>> = {
  'game-fixture': 'fixture',
}

/**
 * Architecture boundaries derived from the discovered manifests.
 *
 * Game packages, runtime directories, owned styles and server adapter
 * permissions follow the generated manifest registry. The server adapter map
 * is the one explicit game registration; compatibility importers are named
 * exceptions for retained data migrations.
 */
const gamePackages: Record<string, string> = { ...testPackageDirectories }
const gameRuntimePackages: Record<string, string> = {}
const gameCss: Record<string, readonly string[]> = {}

const entries: readonly GeneratedCartridge[] = generatedCartridges

for (const entry of entries) {
  const { manifest } = entry
  const directory = manifest.runtime.entry.split('/')[1]
  if (!directory) continue
  gamePackages[directory] = manifest.id
  const runtime = manifest.runtime.entry.match(/^(.*\/runtime\/)/)?.[1]
  if (runtime) gameRuntimePackages[manifest.id] = runtime
  gameCss[manifest.id] = manifest.runtime.styles
}

export const architectureConfig: BoundaryConfig & { compatibilityModules: readonly string[] } = {
  gamePackages,
  gameRuntimePackages,
  allowedGameImporters: Object.fromEntries(
    [...new Set([...Object.values(gamePackages), ...Object.keys(gameCss)])]
      .map(id => [id, [serverAdapter, ...(compatibilityImporters[id] ?? [])]]),
  ),
  gameCss,
  forbiddenGameRuntimeImports: ['react', 'react-dom', 'fastify', 'pg'],
  /** Named data-compatibility code allowed to name historical game ids. */
  compatibilityModules: ['apps/web/src/compat/favorites-v1.ts'],
  /** The retained Nonogram data migration loads the game's grading code only when installed. */
  allowedDynamicImporters: ['apps/server/src/compat/nonogram-boards-v1.ts'],
}
