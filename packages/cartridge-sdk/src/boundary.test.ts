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
  gameUiFiles: { a: ['apps/web/src/a-ui.ts'] },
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
    'apps/web/src/a-ui.ts': "import './a.css'\nimport { a } from '../../../packages/game-a/src/index.js'\nexport const ui = a\n",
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


test('game runtime UI may use React and its own game logic but not platform or legacy UI', () => {
  const root = fixture({
    'packages/game-a/src/index.ts': 'export const a = 1\n',
    'packages/game-a/src/helper.ts': 'export const helper = 1\n',
    'packages/game-a/runtime/entry.tsx': [
      "import React from 'react'",
      "import { a } from '../src/index.js'",
      "import { helper } from '../src/helper.js'",
      "import { legacy } from '../../../apps/web/src/a-ui.ts'",
      "import { shared } from '../../../apps/web/src/platform.ts'",
      "export const runtime = [React, a, helper, legacy, shared]",
    ].join('\n') + '\n',
    'packages/game-b/src/index.ts': 'export const b = 1\n',
    'apps/web/src/a-ui.ts': 'export const legacy = 1\n',
    'apps/web/src/platform.ts': 'export const shared = 1\n',
  })
  try {
    const violations = analyzeCartridgeBoundaries(root, config)
    assert.ok(!violations.some(item => item.rule === 'game_framework_import' && item.file.includes('/runtime/')))
    assert.ok(violations.some(item => item.rule === 'game_to_platform' &&
      item.file === 'packages/game-a/runtime/entry.tsx'))
    assert.ok(violations.some(item => item.rule === 'game_runtime_to_legacy_ui' &&
      item.file === 'packages/game-a/runtime/entry.tsx'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('game logic cannot import its own runtime or legacy browser UI, directly or indirectly', () => {
  const direct = check({
    'packages/game-a/src/index.ts': "import { runtime } from '../runtime/entry.js'\nexport const a = runtime\n",
    'packages/game-a/runtime/entry.tsx': 'export const runtime = 1\n',
  })
  assert.ok(direct.some(item => item.rule === 'game_package_to_ui' &&
    item.file === 'packages/game-a/src/index.ts'))

  const legacy = check({
    'packages/game-a/src/index.ts': "import { ui } from '../../../apps/web/src/a-ui.ts'\nexport const a = ui\n",
    'apps/web/src/a-ui.ts': 'export const ui = 1\n',
  })
  assert.ok(legacy.some(item => item.rule === 'game_package_to_ui' &&
    item.file === 'packages/game-a/src/index.ts'))
})
