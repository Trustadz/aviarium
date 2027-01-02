import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { analyzeCartridgeBoundaries, buildModuleGraph } from './boundary.js'
import type { BoundaryConfig } from './boundary.js'

const config: BoundaryConfig = {
  gamePackages: { 'game-a': 'a', 'game-b': 'b' },
  gameRuntimePackages: { a: 'packages/game-a/runtime/' },
  allowedGameImporters: { a: ['apps/web/src/registration.ts'], b: ['apps/web/src/registration.ts'] },
  gameCss: { a: ['apps/web/src/a.css'] },
  forbiddenGameRuntimeImports: ['react', 'react-dom', 'fastify', 'pg'],
}

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'aviarium-boundary-'))
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), contents)
  }
  return root
}

function check(files: Record<string, string>) {
  const root = fixture(files)
  try {
    return analyzeCartridgeBoundaries(root, config)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('a compliant graph passes, including a declared adapter bridge', () => {
  const violations = check({
    'packages/game-sdk/src/index.ts': 'export const sdk = 1\n',
    'packages/game-a/src/index.ts': "import { sdk } from '../../game-sdk/src/index.js'\nexport const a = sdk\n",
    'packages/game-a/src/local.ts': 'export const local = 1\n',
    'packages/game-b/src/index.ts': 'export const b = 1\n',
    'apps/web/src/registration.ts': "import { a } from '../../../packages/game-a/src/index.js'\nexport const registered = a\n",
    'apps/web/src/shared.ts': "import { registered } from './registration.js'\nexport const shared = registered\n",
    'apps/web/src/a.css': '.a { color: red; }\n',
  })
  assert.deepEqual(violations, [])
})

test('game-to-game imports, direct and through re-exports, are reported', () => {
  const direct = check({
    'packages/game-a/src/index.ts': "import { b } from '../../game-b/src/index.js'\nexport const a = b\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
  })
  assert.ok(direct.some(violation => violation.rule === 'game_to_game' && violation.file === 'packages/game-a/src/index.ts'))

  const reexport = check({
    'packages/game-a/src/index.ts': "export { b } from '../../game-b/src/index.js'\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
  })
  assert.ok(reexport.some(violation => violation.rule === 'game_to_game' && violation.specifier.includes('game-b')))

  const indirect = check({
    'packages/game-a/src/index.ts': "import { helper } from './helper.js'\nexport const a = helper\n",
    'packages/game-a/src/helper.ts': "import { b } from '../../game-b/src/index.js'\nexport const helper = b\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
  })
  assert.ok(indirect.some(violation => violation.rule === 'game_to_game' && violation.file === 'packages/game-a/src/helper.ts'))
  assert.ok(indirect.some(violation => violation.rule === 'game_to_game' && violation.file === 'packages/game-a/src/index.ts' && violation.specifier === '(indirect)'))
})

test('platform code cannot import game code or game CSS without a declared adapter', () => {
  const violations = check({
    'packages/game-a/src/index.ts': 'export const a = 1\n',
    'apps/web/src/a.css': '.a { color: red; }\n',
    'apps/web/src/shared.tsx': "import './a.css'\nimport { a } from '../../../packages/game-a/src/index.js'\nexport const shared = a\n",
  })
  assert.ok(violations.some(violation => violation.rule === 'platform_to_game' && violation.file === 'apps/web/src/shared.tsx'))
  assert.ok(violations.some(violation => violation.rule === 'game_css_in_platform' && violation.file === 'apps/web/src/shared.tsx'))
})

test('indirect shared-package and dynamic-import routes are reported', () => {
  const shared = check({
    'packages/game-sdk/src/helper.ts': "export { b } from '../../game-b/src/index.js'\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
    'apps/web/src/shared.ts': "import { helper } from '../../../packages/game-sdk/src/helper.js'\nexport const x = helper\n",
  })
  assert.ok(shared.some(violation => violation.rule === 'shared_package_to_game' && violation.file === 'packages/game-sdk/src/helper.ts'))

  const dynamic = check({
    'apps/web/src/shared.ts': "export const load = () => import('../../../packages/game-a/src/index.js')\n",
    'packages/game-a/src/index.ts': 'export const a = 1\n',
  })
  assert.ok(dynamic.some(violation => violation.rule === 'platform_to_game' && violation.file === 'apps/web/src/shared.ts'))
})

test('game code cannot reach platform modules or framework packages, and unresolved imports fail', () => {
  const violations = check({
    'packages/game-a/src/index.ts': "import { api } from '../../../apps/web/src/api.js'\nimport React from 'react'\nexport const a = [api, React]\n",
    'apps/web/src/api.ts': 'export const api = 1\n',
    'apps/web/src/unresolved.ts': "import './missing.js'\nexport const x = 1\n",
  })
  assert.ok(violations.some(violation => violation.rule === 'game_to_platform' && violation.file === 'packages/game-a/src/index.ts'))
  assert.ok(violations.some(violation => violation.rule === 'game_framework_import' && violation.file === 'packages/game-a/src/index.ts'))
  assert.ok(violations.some(violation => violation.rule === 'unresolved_local_import' && violation.file === 'apps/web/src/unresolved.ts'))
})

test('graph construction resolves re-exports and dynamic imports', () => {
  const root = fixture({
    'apps/web/src/a.ts': "export * from './b.js'\nexport const dynamic = () => import('./c.js')\n",
    'apps/web/src/b.ts': 'export const b = 1\n',
    'apps/web/src/c.ts': 'export const c = 1\n',
  })
  try {
    const graph = buildModuleGraph(root)
    const imports = graph.nodes.get('apps/web/src/a.ts')?.imports ?? []
    assert.deepEqual(imports.map(edge => edge.resolved).sort(), ['apps/web/src/b.ts', 'apps/web/src/c.ts'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('imports of generated dist output are not source boundary violations', () => {
  const violations = check({
    'scripts/probe.mjs': "import { value } from '../dist/packages/example/src/index.js'\nexport const x = value\n",
  })
  assert.deepEqual(violations, [])
})


test('game runtime UI may use React and its own game logic but not platform code', () => {
  const root = fixture({
    'packages/game-a/src/index.ts': 'export const a = 1\n',
    'packages/game-a/src/helper.ts': 'export const helper = 1\n',
    'packages/game-a/runtime/entry.tsx': [
      "import React from 'react'",
      "import { a } from '../src/index.js'",
      "import { helper } from '../src/helper.js'",
      "import { shared } from '../../../apps/web/src/platform.ts'",
      "export const runtime = [React, a, helper, shared]",
    ].join('\n') + '\n',
    'packages/game-b/src/index.ts': 'export const b = 1\n',
    'apps/web/src/platform.ts': 'export const shared = 1\n',
  })
  try {
    const violations = analyzeCartridgeBoundaries(root, config)
    assert.ok(!violations.some(item => item.rule === 'game_framework_import' && item.file.includes('/runtime/')))
    assert.ok(violations.some(item => item.rule === 'game_to_platform' &&
      item.file === 'packages/game-a/runtime/entry.tsx'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('game logic cannot import its own browser runtime, directly or indirectly', () => {
  const direct = check({
    'packages/game-a/src/index.ts': "import { runtime } from '../runtime/entry.js'\nexport const a = runtime\n",
    'packages/game-a/runtime/entry.tsx': 'export const runtime = 1\n',
  })
  assert.ok(direct.some(item => item.rule === 'game_package_to_runtime' &&
    item.file === 'packages/game-a/src/index.ts'))

})

test('workspace package specifiers resolve to their owning game package', () => {
  const packages = {
    'packages/game-a/package.json': JSON.stringify({ name: '@aviarium/game-a', exports: './src/index.ts' }),
    'packages/game-a/src/index.ts': "import { b } from '@aviarium/game-b'\nimport { shared } from '@aviarium/cartridge-sdk'\nexport const a = [b, shared]\n",
    'packages/game-b/package.json': JSON.stringify({ name: '@aviarium/game-b', exports: './src/index.ts' }),
    'packages/game-b/src/index.ts': 'export const b = 1\n',
    'apps/web/src/shared.ts': "import { a } from '@aviarium/game-a'\nexport const shared = a\n",
    'packages/cartridge-sdk/package.json': JSON.stringify({ name: '@aviarium/cartridge-sdk', exports: './src/index.ts' }),
    'packages/cartridge-sdk/src/index.ts': "export { shared } from '../../../apps/web/src/shared.ts'\n",
  }
  const gameToGame = check(packages)
  assert.ok(gameToGame.some(item => item.rule === 'game_to_game' &&
    item.file === 'packages/game-a/src/index.ts'))
  assert.ok(gameToGame.some(item => item.rule === 'platform_to_game' &&
    item.file === 'apps/web/src/shared.ts'))
  assert.ok(gameToGame.some(item => item.rule === 'shared_package_to_platform' &&
    item.file === 'packages/cartridge-sdk/src/index.ts'))
  assert.ok(gameToGame.some(item => item.rule === 'game_to_platform' &&
    item.file === 'packages/game-a/src/index.ts' && item.specifier === '(indirect)'))
})

test('a named compatibility module may load optional game logic dynamically', () => {
  const root = fixture({
    'apps/server/src/compat/legacy.ts': "export const load = () => import('./' + 'optional.js')\n",
  })
  try {
    const rejected = analyzeCartridgeBoundaries(root, config)
      .filter(item => item.rule === 'nonliteral_import' && item.file === 'apps/server/src/compat/legacy.ts')
    assert.equal(rejected.length, 1)
    const allowed = analyzeCartridgeBoundaries(root, {
      ...config, allowedDynamicImporters: ['apps/server/src/compat/legacy.ts'],
    }).filter(item => item.rule === 'nonliteral_import' && item.file === 'apps/server/src/compat/legacy.ts')
    assert.deepEqual(allowed, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('require, dynamic imports and configured aliases are part of the dependency graph', () => {
  const direct = check({
    'packages/game-a/package.json': JSON.stringify({ name: '@aviarium/game-a', exports: './src/index.ts' }),
    'packages/game-a/src/index.ts': "const b = require('../../game-b/src/index.js')\nexport const a = b\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
  })
  assert.ok(direct.some(item => item.rule === 'game_to_game' &&
    item.file === 'packages/game-a/src/index.ts'))

  const dynamic = check({
    'packages/game-a/src/index.ts': "export const load = (name) => import(name)\n",
  })
  assert.ok(dynamic.some(item => item.rule === 'nonliteral_import' &&
    item.file === 'packages/game-a/src/index.ts'))

  const aliased = check({
    'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '~b/*': ['packages/game-b/src/*'] } } }),
    'packages/game-a/src/index.ts': "import { b } from '~b/index.js'\nexport const a = b\n",
    'packages/game-b/src/index.ts': 'export const b = 1\n',
  })
  assert.ok(aliased.some(item => item.rule === 'game_to_game' &&
    item.file === 'packages/game-a/src/index.ts'))
})
