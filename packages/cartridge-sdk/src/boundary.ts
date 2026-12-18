import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

export type BoundaryRule =
  | 'game_to_game'
  | 'game_to_platform'
  | 'game_framework_import'
  | 'platform_to_game'
  | 'shared_package_to_game'
  | 'game_css_in_platform'
  | 'game_package_to_ui'
  | 'game_runtime_to_legacy_ui'
  | 'unresolved_local_import'

export interface BoundaryViolation {
  rule: BoundaryRule
  file: string
  specifier: string
  target?: string
  message: string
}

export interface BoundaryConfig {
  /** Repository-relative game package directory to stable game id. */
  gamePackages: Readonly<Record<string, string>>
  /** Self-contained cartridge runtime directories, classified as game runtime UI. */
  gameRuntimePackages?: Readonly<Record<string, string>>
  /**
   * Legacy game-owned browser UI currently co-located under apps/web. These
   * files are game implementation, not platform code, until their game phase
   * moves them into a cartridge.
   */
  gameUiFiles: Readonly<Record<string, readonly string[]>>
  /**
   * Platform files allowed to bridge to one game's implementation. This is the
   * adapter/registration boundary and must stay narrow.
   */
  allowedGameImporters: Readonly<Record<string, readonly string[]>>
  /** Game-owned CSS files, classified as game implementation. */
  gameCss: Readonly<Record<string, readonly string[]>>
  /** Framework modules that game-owned shared packages must never import. */
  forbiddenGameRuntimeImports: readonly string[]
}

interface ImportEdge {
  specifier: string
  resolved?: string
  typeOnly: boolean
}

interface ModuleNode {
  file: string
  imports: ImportEdge[]
}

export interface ModuleGraph {
  root: string
  nodes: ReadonlyMap<string, ModuleNode>
}

const sourceExtensions = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']
const cssExtensions = ['.css']
const assetExtensions = ['.avif', '.gif', '.jpg', '.jpeg', '.png', '.svg', '.webp', '.json']
const resolvableExtensions = [...sourceExtensions, ...cssExtensions, ...assetExtensions]

function shouldScan(file: string): boolean {
  const normalized = file.split(sep).join('/')
  if (normalized.includes('/node_modules/') || normalized.includes('/dist/')) return false
  if (normalized.includes('/.git/')) return false
  if (/\.test\.(?:ts|tsx|mjs|cjs)$/.test(normalized)) return false
  if (normalized.startsWith('tests/')) return false
  if (!normalized.startsWith('apps/') && !normalized.startsWith('packages/') && !normalized.startsWith('scripts/')) return false
  return sourceExtensions.includes(extname(file)) || cssExtensions.includes(extname(file))
}

function walk(root: string, directory: string, found: string[]) {
  const absolute = join(root, directory)
  if (!existsSync(absolute)) return
  for (const entry of readdirSync(absolute)) {
    const path = join(absolute, entry)
    const stat = statSync(path)
    if (stat.isDirectory()) {
      const rel = relative(root, path).split(sep).join('/')
      if (rel === 'node_modules' || rel.endsWith('/node_modules') || rel === 'dist' || rel.endsWith('/dist')) continue
      walk(root, join(directory, entry), found)
    } else {
      const rel = relative(root, path).split(sep).join('/')
      if (shouldScan(rel)) found.push(rel)
    }
  }
}

function resolveLocal(root: string, fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return undefined
  const cleaned = specifier.split('?')[0].split('#')[0]
  const base = cleaned.startsWith('/') ? join(root, cleaned) : resolve(root, fromFile, '..', cleaned)
  const candidates: string[] = []
  if (resolvableExtensions.includes(extname(base))) {
    candidates.push(base)
    if (extname(base) === '.js') {
      const stem = base.slice(0, -3)
      candidates.push(stem + '.ts', stem + '.tsx')
    }
  } else {
    for (const extension of resolvableExtensions) candidates.push(base + extension)
  }
  for (const extension of resolvableExtensions) candidates.push(join(base, 'index' + extension))
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return relative(root, candidate).split(sep).join('/')
  }
  return undefined
}

function isBuildOutput(root: string, fromFile: string, specifier: string): boolean {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return false
  const cleaned = specifier.split('?')[0].split('#')[0]
  const base = cleaned.startsWith('/') ? join(root, cleaned) : resolve(root, fromFile, '..', cleaned)
  const relativePath = relative(root, base).split(sep).join('/')
  return relativePath === 'dist' || relativePath.startsWith('dist/')
}

function stringLiteral(node: ts.Node): string | undefined {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : undefined
}

function parseImports(root: string, file: string, source: string): ImportEdge[] {
  const imports: ImportEdge[] = []
  const extension = extname(file)
  if (extension === '.css') {
    const pattern = /@import\s+(?:url\(\s*)?['"]?([^'")\s]+)['"]?\s*\)?/g
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1]
      if (specifier) imports.push({ specifier, resolved: resolveLocal(root, file, specifier), typeOnly: false })
    }
    return imports
  }
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    extension === '.tsx' || extension === '.jsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  function add(specifier: string | undefined, typeOnly: boolean) {
    if (!specifier) return
    imports.push({ specifier, resolved: resolveLocal(root, file, specifier), typeOnly })
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      add(stringLiteral(node.moduleSpecifier), Boolean(node.importClause?.isTypeOnly))
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(stringLiteral(node.moduleSpecifier), node.isTypeOnly)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node.arguments[0] && stringLiteral(node.arguments[0]), false)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(stringLiteral(node.moduleReference.expression), node.isTypeOnly)
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(stringLiteral(node.argument.literal), true)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return imports
}

/** Build the production import graph, including dynamic imports and re-exports. */
export function buildModuleGraph(root: string): ModuleGraph {
  const files: string[] = []
  for (const directory of ['apps', 'packages', 'scripts']) walk(root, directory, files)
  files.sort()
  const nodes = new Map<string, ModuleNode>()
  for (const file of files) {
    nodes.set(file, { file, imports: parseImports(root, file, readFileSync(join(root, file), 'utf8')) })
  }
  return { root, nodes }
}

function externalPackage(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) return undefined
  const parts = specifier.split('/')
  return parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

export type ModuleOwner =
  | { kind: 'game-package'; id: string }
  | { kind: 'game-runtime'; id: string }
  | { kind: 'game-ui'; id: string }
  | { kind: 'platform' }
  | { kind: 'shared' }
  | { kind: 'tooling' }

export function moduleOwner(file: string, config: BoundaryConfig): ModuleOwner {
  for (const [id, directory] of Object.entries(config.gameRuntimePackages ?? {})) {
    if (file.startsWith(directory)) return { kind: 'game-runtime', id }
  }
  for (const [directory, id] of Object.entries(config.gamePackages)) {
    if (file.startsWith('packages/' + directory + '/')) return { kind: 'game-package', id }
  }
  for (const [id, files] of Object.entries(config.gameUiFiles)) {
    if (files.includes(file)) return { kind: 'game-ui', id }
  }
  for (const [id, files] of Object.entries(config.gameCss)) {
    if (files.includes(file)) return { kind: 'game-ui', id }
  }
  if (file.startsWith('packages/game-sdk/') || file.startsWith('packages/cartridge-sdk/') ||
      file.startsWith('packages/cartridge-runtime/') || file.startsWith('packages/cartridge-design-system/')) return { kind: 'shared' }
  if (file.startsWith('scripts/')) return { kind: 'tooling' }
  if (file.startsWith('apps/') || file.startsWith('packages/')) return { kind: 'platform' }
  return { kind: 'tooling' }
}

function gameKind(owner: ModuleOwner): owner is { kind: 'game-package' | 'game-runtime' | 'game-ui'; id: string } {
  return owner.kind === 'game-package' || owner.kind === 'game-runtime' || owner.kind === 'game-ui'
}

function allowedImporter(config: BoundaryConfig, gameId: string, file: string): boolean {
  return (config.allowedGameImporters[gameId] ?? []).includes(file)
}

/**
 * Check direct imports, dynamic imports and re-exports. The graph includes
 * every production module, so a deliberate indirect route is caught at the
 * edge that first crosses the boundary or by the transitive pass below.
 */
export function analyzeCartridgeBoundaries(root: string, config: BoundaryConfig, graph = buildModuleGraph(root)): BoundaryViolation[] {
  const violations: BoundaryViolation[] = []
  for (const node of graph.nodes.values()) {
    const from = moduleOwner(node.file, config)
    for (const edge of node.imports) {
      const external = externalPackage(edge.specifier)
      if (from.kind === 'game-package' && external && config.forbiddenGameRuntimeImports.includes(external)) {
        violations.push({
          rule: 'game_framework_import', file: node.file, specifier: edge.specifier, target: external,
          message: node.file + ' (game ' + from.id + ') imports forbidden runtime package ' + external,
        })
      }
      if (!edge.resolved) {
        if ((edge.specifier.startsWith('.') || edge.specifier.startsWith('/')) &&
            !isBuildOutput(root, node.file, edge.specifier)) {
          violations.push({
            rule: 'unresolved_local_import', file: node.file, specifier: edge.specifier,
            message: node.file + ' imports an unresolved local module ' + edge.specifier,
          })
        }
        continue
      }
      const target = edge.resolved
      const to = moduleOwner(target, config)
      if (gameKind(from) && gameKind(to) && from.id !== to.id) {
        violations.push({
          rule: 'game_to_game', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' (game ' + from.id + ') imports game ' + to.id + ' implementation',
        })
      }
      if ((from.kind === 'game-package' || from.kind === 'game-runtime') && to.kind === 'platform') {
        violations.push({
          rule: 'game_to_platform', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' (game ' + from.id + ') imports platform module ' + target,
        })
      }
      if (from.kind === 'game-package' && gameKind(to) && from.id === to.id && (to.kind === 'game-ui' || to.kind === 'game-runtime')) {
        violations.push({
          rule: 'game_package_to_ui', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' (game ' + from.id + ' logic) imports browser UI ' + target,
        })
      }
      if (from.kind === 'game-runtime' && gameKind(to) && from.id === to.id && to.kind === 'game-ui') {
        violations.push({
          rule: 'game_runtime_to_legacy_ui', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' (game ' + from.id + ' runtime) imports legacy browser UI ' + target,
        })
      }
      if (from.kind === 'shared' && gameKind(to)) {
        violations.push({
          rule: 'shared_package_to_game', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' is a shared platform package and must not import game ' + to.id,
        })
      }
      if (from.kind === 'platform' && gameKind(to) && !allowedImporter(config, to.id, node.file)) {
        const rule = config.gameCss[to.id]?.includes(target) ? 'game_css_in_platform' : 'platform_to_game'
        violations.push({
          rule, file: node.file, specifier: edge.specifier, target,
          message: node.file + ' is not an allowed adapter for game ' + to.id + ' and imports ' + target,
        })
      }
    }
  }

  // Indirect dependencies: a game must not reach another game or legacy UI
  // through any helper; shared packages must not reach games at all.
  for (const node of graph.nodes.values()) {
    const from = moduleOwner(node.file, config)
    if (from.kind !== 'game-package' && from.kind !== 'game-runtime' && from.kind !== 'shared') continue
    const reached = new Map<string, { target: string; path: string[]; rule: BoundaryRule }>()
    const visited = new Set<string>()
    const queue: { file: string; path: string[] }[] = []
    for (const edge of node.imports) {
      if (edge.resolved) queue.push({ file: edge.resolved, path: [node.file, edge.resolved] })
    }
    while (queue.length) {
      const current = queue.shift()!
      if (visited.has(current.file)) continue
      visited.add(current.file)
      const owner = moduleOwner(current.file, config)
      let rule: BoundaryRule | undefined
      if (gameKind(owner)) {
        if (from.kind === 'shared') rule = 'shared_package_to_game'
        else if (owner.id !== from.id) rule = 'game_to_game'
        else if (from.kind === 'game-package' && (owner.kind === 'game-ui' || owner.kind === 'game-runtime')) {
          rule = 'game_package_to_ui'
        } else if (from.kind === 'game-runtime' && owner.kind === 'game-ui') {
          rule = 'game_runtime_to_legacy_ui'
        }
        if (rule) {
          const key = owner.kind + ':' + owner.id
          if (!reached.has(key)) reached.set(key, { target: owner.id, path: current.path, rule })
          continue
        }
      }
      if (owner.kind === 'platform' && from.kind === 'shared') continue
      const next = graph.nodes.get(current.file)
      if (!next) continue
      for (const edge of next.imports) {
        if (edge.resolved && !visited.has(edge.resolved)) {
          queue.push({ file: edge.resolved, path: [...current.path, edge.resolved] })
        }
      }
    }
    for (const { target, path, rule } of reached.values()) {
      if (violations.some(item => item.file === node.file && item.rule === rule)) continue
      const message = rule === 'shared_package_to_game'
        ? node.file + ' reaches game ' + target + ' through ' + path.join(' -> ')
        : rule === 'game_to_game'
          ? node.file + ' (game ' + (from.kind === 'shared' ? '?' : from.id) + ') reaches game ' + target + ' through ' + path.join(' -> ')
          : node.file + ' (game ' + (from.kind === 'shared' ? '?' : from.id) + ') reaches browser UI ' + target + ' through ' + path.join(' -> ')
      violations.push({ rule, file: node.file, specifier: '(indirect)', target, message })
    }
  }

  return violations
}

export interface RepositoryBoundaryReport {
  violations: readonly BoundaryViolation[]
  files: number
  edges: number
}

export function repositoryBoundaryReport(root: string, config: BoundaryConfig): RepositoryBoundaryReport {
  const graph = buildModuleGraph(root)
  let edges = 0
  for (const node of graph.nodes.values()) edges += node.imports.length
  return { violations: analyzeCartridgeBoundaries(root, config, graph), files: graph.nodes.size, edges }
}
