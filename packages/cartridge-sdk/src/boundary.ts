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
  | 'game_package_to_runtime'
  | 'shared_package_to_platform'
  | 'nonliteral_import'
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
   * Platform files allowed to bridge to one game's implementation. This is the
   * adapter/registration boundary and must stay narrow.
   */
  allowedGameImporters: Readonly<Record<string, readonly string[]>>
  /** Game-owned CSS files, classified as game implementation. */
  gameCss: Readonly<Record<string, readonly string[]>>
  /** Framework modules that game-owned shared packages must never import. */
  forbiddenGameRuntimeImports: readonly string[]
  /** Named historical compatibility modules allowed to load optional game logic at runtime. */
  allowedDynamicImporters?: readonly string[]
}

interface ImportEdge {
  specifier: string
  resolved?: string
  typeOnly: boolean
  nonLiteral?: boolean
}

interface WorkspacePackage {
  name: string
  directory: string
  exports?: unknown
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
  return resolveFile(root, base)
}

function resolveFile(root: string, base: string): string | undefined {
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

function readWorkspacePackages(root: string): WorkspacePackage[] {
  const packages: WorkspacePackage[] = []
  for (const owner of ['packages', 'apps']) {
    const directory = join(root, owner)
    if (!existsSync(directory)) continue
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const manifest = join(directory, entry.name, 'package.json')
      if (!existsSync(manifest)) continue
      try {
        const data = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown; exports?: unknown }
        if (typeof data.name !== 'string') continue
        packages.push({ name: data.name, directory: owner + '/' + entry.name, exports: data.exports })
      } catch { /* An invalid package manifest is not a workspace alias. */ }
    }
  }
  return packages
}

function exportTarget(exports: unknown, subpath: string): string | undefined {
  if (typeof exports === 'string') return subpath === '.' ? exports : undefined
  if (!exports || typeof exports !== 'object') return undefined
  const record = exports as Record<string, unknown>
  const value = record[subpath]
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const conditional = value as Record<string, unknown>
    for (const key of ['types', 'import', 'default', 'require']) {
      if (typeof conditional[key] === 'string') return conditional[key] as string
    }
  }
  return undefined
}

function resolveWorkspace(root: string, specifier: string, packages: readonly WorkspacePackage[]): string | undefined {
  const pkg = packages.find(item => specifier === item.name || specifier.startsWith(item.name + '/'))
  if (!pkg) return undefined
  const subpath = specifier === pkg.name ? '.' : './' + specifier.slice(pkg.name.length + 1)
  const target = exportTarget(pkg.exports, subpath) ?? (subpath === '.' && !pkg.exports ? './src/index.ts' : undefined)
  if (!target) return undefined
  return resolveFile(root, join(root, pkg.directory, target))
}

function resolveConfiguredAlias(root: string, specifier: string): string | undefined {
  const configPath = join(root, 'tsconfig.json')
  if (!existsSync(configPath)) return undefined
  try {
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as {
      compilerOptions?: { baseUrl?: string; paths?: Record<string, readonly string[]> }
    }
    const options = config.compilerOptions
    const baseUrl = join(root, options?.baseUrl ?? '.')
    for (const [alias, targets] of Object.entries(options?.paths ?? {})) {
      const wildcard = alias.includes('*') ? alias.slice(0, alias.indexOf('*')) : undefined
      const suffix = wildcard ? alias.slice(alias.indexOf('*') + 1) : undefined
      if (wildcard === undefined ? alias !== specifier : !specifier.startsWith(wildcard!) || !specifier.endsWith(suffix!)) continue
      const capture = wildcard === undefined ? '' : specifier.slice(wildcard.length, specifier.length - suffix!.length)
      for (const target of targets) {
        const resolvedTarget = target.replace('*', capture)
        const found = resolveFile(root, resolve(baseUrl, resolvedTarget))
        if (found) return found
      }
    }
  } catch { /* A malformed config does not add aliases. */ }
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

function parseImports(root: string, file: string, source: string, packages: readonly WorkspacePackage[]): ImportEdge[] {
  const imports: ImportEdge[] = []
  const extension = extname(file)
  if (extension === '.css') {
    const pattern = /@import\s+(?:url\(\s*)?['"]?([^'")\s]+)['"]?\s*\)?/g
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1]
      if (specifier) imports.push({ specifier, resolved: resolveLocal(root, file, specifier) ??
        resolveWorkspace(root, specifier, packages) ?? resolveConfiguredAlias(root, specifier), typeOnly: false })
    }
    return imports
  }
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    extension === '.tsx' || extension === '.jsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  function add(specifier: string | undefined, typeOnly: boolean, nonLiteral = false) {
    if (!specifier) {
      if (nonLiteral) imports.push({ specifier: '(nonliteral)', typeOnly, nonLiteral: true })
      return
    }
    imports.push({
      specifier, typeOnly, nonLiteral,
      resolved: resolveLocal(root, file, specifier) ?? resolveWorkspace(root, specifier, packages) ??
        resolveConfiguredAlias(root, specifier),
    })
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      add(stringLiteral(node.moduleSpecifier), Boolean(node.importClause?.isTypeOnly))
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(stringLiteral(node.moduleSpecifier), node.isTypeOnly)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const literal = node.arguments[0] ? stringLiteral(node.arguments[0]) : undefined
      add(literal, false, !literal)
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') {
      const literal = node.arguments[0] ? stringLiteral(node.arguments[0]) : undefined
      add(literal, false, !literal)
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
  const packages = readWorkspacePackages(root)
  const nodes = new Map<string, ModuleNode>()
  for (const file of files) {
    nodes.set(file, { file, imports: parseImports(root, file, readFileSync(join(root, file), 'utf8'), packages) })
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
  | { kind: 'game-css'; id: string }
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
  for (const [id, files] of Object.entries(config.gameCss)) {
    if (files.includes(file)) return { kind: 'game-css', id }
  }
  if (file.startsWith('packages/game-sdk/') || file.startsWith('packages/cartridge-sdk/') ||
      file.startsWith('packages/cartridge-runtime/') || file.startsWith('packages/cartridge-design-system/')) return { kind: 'shared' }
  if (file.startsWith('scripts/')) return { kind: 'tooling' }
  if (file.startsWith('apps/') || file.startsWith('packages/')) return { kind: 'platform' }
  return { kind: 'tooling' }
}

function gameKind(owner: ModuleOwner): owner is { kind: 'game-package' | 'game-runtime' | 'game-css'; id: string } {
  return owner.kind === 'game-package' || owner.kind === 'game-runtime' || owner.kind === 'game-css'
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
      if (edge.nonLiteral) {
        if (!config.allowedDynamicImporters?.includes(node.file)) {
          violations.push({
            rule: 'nonliteral_import', file: node.file, specifier: edge.specifier,
            message: node.file + ' imports a module with a non-literal specifier',
          })
        }
        continue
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
      if (from.kind === 'game-package' && gameKind(to) && from.id === to.id && to.kind === 'game-runtime') {
        violations.push({
          rule: 'game_package_to_runtime', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' (game ' + from.id + ' logic) imports its browser runtime ' + target,
        })
      }
      if (from.kind === 'shared' && gameKind(to)) {
        violations.push({
          rule: 'shared_package_to_game', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' is a shared platform package and must not import game ' + to.id,
        })
      }
      if (from.kind === 'shared' && to.kind === 'platform') {
        violations.push({
          rule: 'shared_package_to_platform', file: node.file, specifier: edge.specifier, target,
          message: node.file + ' is a shared platform package and must not import platform module ' + target,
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

  // Indirect dependencies: a game must not reach another game or browser UI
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
        else if (from.kind === 'game-package' && owner.kind === 'game-runtime') {
          rule = 'game_package_to_runtime'
        }
        if (rule) {
          const key = owner.kind + ':' + owner.id
          if (!reached.has(key)) reached.set(key, { target: owner.id, path: current.path, rule })
          continue
        }
      }
      if (owner.kind === 'platform' && (from.kind === 'shared' || from.kind === 'game-package' || from.kind === 'game-runtime')) {
        const rule: BoundaryRule = from.kind === 'shared' ? 'shared_package_to_platform' : 'game_to_platform'
        const key = owner.kind
        if (!reached.has(key)) reached.set(key, { target: 'platform', path: current.path, rule })
        continue
      }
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
        : rule === 'shared_package_to_platform'
          ? node.file + ' is a shared platform package and reaches platform module ' + target + ' through ' + path.join(' -> ')
          : rule === 'game_to_platform'
            ? node.file + ' (game ' + ('id' in from ? from.id : '?') + ') reaches platform module ' + target + ' through ' + path.join(' -> ')
            : rule === 'game_to_game'
              ? node.file + ' (game ' + (from.kind === 'shared' ? '?' : from.id) + ') reaches game ' + target + ' through ' + path.join(' -> ')
              : node.file + ' (game ' + (from.kind === 'shared' ? '?' : from.id) + ') reaches the browser runtime ' + target + ' through ' + path.join(' -> ')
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
