import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build as viteBuild } from 'vite'
import { generateCartridges } from './generate-cartridges.js'
import type { CartridgeManifest } from '../packages/cartridge-sdk/src/manifest.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const outputRoot = join(root, 'dist/cartridges')
const packArtRoot = join(root, 'dist/pack-art')

interface BuiltFile {
  name: string
  bytes: Buffer
  mediaType: string
}

interface PackageFile {
  url: string
  integrity: string
  bytes: number
  mediaType: string
  role: string
  key?: string
}

function normalize(path: string) {
  return path.split(sep).join('/')
}

function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest()
}

function integrityOf(bytes: Buffer) {
  return 'sha256-' + sha256(bytes).toString('base64')
}

function mediaTypeOf(path: string) {
  switch (extname(path).toLowerCase()) {
    case '.svg': return 'image/svg+xml'
    case '.png': return 'image/png'
    case '.jpg': case '.jpeg': return 'image/jpeg'
    case '.webp': return 'image/webp'
    case '.avif': return 'image/avif'
    case '.gif': return 'image/gif'
    case '.css': return 'text/css'
    case '.js': return 'text/javascript'
    case '.json': return 'application/json'
    default: return 'application/octet-stream'
  }
}

function sanitizeKey(key: string) {
  return key.replace(/[^a-zA-Z0-9-]+/g, '-')
}

function scriptSafety(source: string, label: string) {
  if (/<\/script/i.test(source) || /<!--|-->/i.test(source)) {
    throw new Error('Cartridge script is not safe for inline srcdoc delivery: ' + label)
  }
}

async function buildModule(entry: string, define: Record<string, string>, format: 'es' | 'iife', fileName: string) {
  const result = await viteBuild({
    configFile: false,
    root,
    logLevel: 'silent',
    define,
    build: {
      write: false,
      target: 'es2022',
      minify: true,
      cssCodeSplit: false,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      rollupOptions: {
        input: join(root, entry),
        output: {
          format,
          inlineDynamicImports: true,
          entryFileNames: fileName,
          chunkFileNames: fileName,
          assetFileNames: fileName,
        },
      },
    },
  })
  const outputs = (Array.isArray(result) ? result : [result]) as Array<{ output: Array<Record<string, unknown>> }>
  const files = outputs.flatMap(output => output.output)
  const chunks = files.filter(file => file.type === 'chunk') as Array<Record<string, unknown>>
  const assets = files.filter(file => file.type === 'asset') as Array<Record<string, unknown>>
  if (chunks.length !== 1) throw new Error('Cartridge entry did not build one self-contained chunk: ' + entry)
  if (assets.length) throw new Error('Cartridge entry emitted unexpected assets: ' + entry)
  const chunk = chunks[0]!
  if (Array.isArray(chunk.imports) && chunk.imports.length)
    throw new Error('Cartridge entry is not self-contained: ' + entry)
  if (Array.isArray(chunk.dynamicImports) && chunk.dynamicImports.length)
    throw new Error('Cartridge entry contains a dynamic import: ' + entry)
  const modules = chunk.modules as Record<string, unknown> | undefined
  if (modules) {
    const ownPackage = entry.split('/').slice(0, 2).join('/') + '/'
    const sharedPackages = ['packages/cartridge-design-system/', 'packages/cartridge-runtime/',
      'packages/cartridge-sdk/', 'packages/game-sdk/']
    for (const id of Object.keys(modules)) {
      const file = normalize(relative(root, id))
      if (!file.startsWith('packages/') || file.startsWith(ownPackage)) continue
      if (sharedPackages.some(prefix => file.startsWith(prefix))) continue
      if (file.startsWith('packages/')) throw new Error('Cartridge bundle contains a foreign package input: ' +
        file + ' in ' + entry)
    }
  }
  const code = String(chunk.code ?? '')
  scriptSafety(code, entry)
  return { code, fileName: String(chunk.fileName ?? fileName) }
}

function readCss(file: string, rootDirectory: string, resources: ReadonlyMap<string, string>, stack: Set<string>): string {
  const absolute = resolve(rootDirectory, file)
  if (stack.has(absolute)) throw new Error('CSS import cycle: ' + absolute)
  stack.add(absolute)
  let css = readFileSync(absolute, 'utf8')
  css = css.replace(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s]+)\1\s*\)?\s*;/g, (_match, _quote, specifier: string) => {
    if (specifier.startsWith('data:')) return ''
    if (/^(?:[a-z]+:)?\/\//i.test(specifier) || specifier.startsWith('/'))
      throw new Error('Cartridge CSS may not import a URL: ' + specifier + ' in ' + relative(root, absolute))
    const target = normalize(relative(root, resolve(dirname(absolute), specifier)))
    return readCss(target, root, resources, stack)
  })
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, _quote, raw: string) => {
    const specifier = raw.trim()
    if (specifier.startsWith('data:') || specifier.startsWith('#')) return match
    if (/^(?:[a-z]+:)?\/\//i.test(specifier) || specifier.startsWith('/'))
      throw new Error('Cartridge CSS may not reference a URL: ' + specifier + ' in ' + relative(root, absolute))
    const target = normalize(relative(root, resolve(dirname(absolute), specifier)))
    const key = resources.get(target)
    if (!key) throw new Error('Undeclared cartridge CSS resource: ' + target + ' in ' + relative(root, absolute))
    return 'url("__CARTRIDGE_RESOURCE__' + key + '__")'
  })
  stack.delete(absolute)
  return css
}

function buildCss(manifest: CartridgeManifest) {
  const resources = new Map(manifest.runtime.resources.map(resource => [resource.path, resource.key]))
  const shared = [
    'packages/cartridge-design-system/src/runtime-base.css',
    'packages/cartridge-design-system/src/design-system.css',
  ]
  return [...shared, ...manifest.runtime.styles]
    .map(path => readCss(path, root, resources, new Set()))
    .join('\n')
}

function packageMetadata(manifest: CartridgeManifest) {
  return {
    packageId: manifest.id,
    packageVersion: manifest.runtime.packageVersion,
    contractVersion: manifest.runtime.contractVersion,
    supportedContractVersions: manifest.runtime.supportedContractVersions,
    modes: manifest.runtime.modes,
    optionalCapabilities: manifest.capabilities.optional,
    standardControls: manifest.standardControls,
  }
}

async function buildPackage(manifest: CartridgeManifest) {
  const meta = packageMetadata(manifest)
  const main = await buildModule(manifest.runtime.entry, {
    __CARTRIDGE_PACKAGE__: JSON.stringify(meta),
  }, 'es', 'main.js')
  const files: BuiltFile[] = [{
    name: 'main.js', bytes: Buffer.from(main.code, 'utf8'), mediaType: 'text/javascript',
  }]
  const workers: Record<string, string> = {}
  for (const worker of manifest.runtime.workers) {
    const built = await buildModule(worker.path, {}, 'iife', 'worker-' + worker.name + '.js')
    files.push({
      name: 'worker-' + worker.name + '.js', bytes: Buffer.from(built.code, 'utf8'), mediaType: 'text/javascript',
    })
    workers[worker.name] = 'worker-' + worker.name + '.js'
  }
  const css = buildCss(manifest)
  files.push({ name: 'style.css', bytes: Buffer.from(css, 'utf8'), mediaType: 'text/css' })
  const resources = new Map<string, { file: string; mediaType: string }>()
  for (const resource of manifest.runtime.resources) {
    const bytes = readFileSync(join(root, resource.path))
    const extension = extname(resource.path) || '.bin'
    const file = 'resource-' + sanitizeKey(resource.key) + extension
    const mediaType = resource.mediaType ?? mediaTypeOf(resource.path)
    files.push({ name: file, bytes, mediaType })
    resources.set(resource.key, { file, mediaType })
  }
  for (const file of files) {
    if (file.mediaType.startsWith('text/javascript')) scriptSafety(file.bytes.toString('utf8'), file.name)
  }
  const identities = files.map(file => ({
    name: file.name, integrity: integrityOf(file.bytes), bytes: file.bytes.byteLength, mediaType: file.mediaType,
  })).sort((left, right) => left.name.localeCompare(right.name))
  const generation = sha256(Buffer.from(JSON.stringify({ manifest: manifest.id, packageVersion: manifest.runtime.packageVersion,
    contractVersion: manifest.runtime.contractVersion, files: identities }))).toString('hex').slice(0, 16)
  const baseUrl = '/cartridges/' + manifest.id + '/' + generation + '/'
  const packageFiles: PackageFile[] = identities.map(identity => ({
    url: baseUrl + identity.name,
    integrity: identity.integrity,
    bytes: identity.bytes,
    mediaType: identity.mediaType,
    role: identity.name === 'main.js' ? 'entry' : identity.name === 'style.css' ? 'style'
      : identity.name.startsWith('worker-') ? 'worker' : 'resource',
    ...(identity.name.startsWith('resource-')
      ? { key: [...resources.entries()].find(([, value]) => value.file === identity.name)?.[0] }
      : {}),
  }))
  const directory = join(outputRoot, manifest.id, generation)
  mkdirSync(directory, { recursive: true })
  for (const file of files) writeFileSync(join(directory, file.name), file.bytes)
  return {
    id: manifest.id,
    generation,
    packageVersion: manifest.runtime.packageVersion,
    contractVersion: manifest.runtime.contractVersion,
    packageFormatVersion: manifest.runtime.packageFormatVersion,
    supportedContractVersions: manifest.runtime.supportedContractVersions,
    modes: manifest.runtime.modes,
    entry: baseUrl + 'main.js',
    entryIntegrity: packageFiles.find(file => file.role === 'entry')!.integrity,
    workers: Object.fromEntries(Object.entries(workers).map(([name, file]) => [name, baseUrl + file])),
    styles: [baseUrl + 'style.css'],
    resources: Object.fromEntries([...resources.entries()].map(([key, value]) => [key, {
      url: baseUrl + value.file, mediaType: value.mediaType,
      integrity: packageFiles.find(file => file.url === baseUrl + value.file)!.integrity,
    }])),
    files: packageFiles,
  }
}

async function main() {
  const { entries } = generateCartridges(root)
  rmSync(outputRoot, { recursive: true, force: true })
  mkdirSync(outputRoot, { recursive: true })
  rmSync(packArtRoot, { recursive: true, force: true })
  mkdirSync(packArtRoot, { recursive: true })
  for (const directory of readdirSync(join(root, 'packages'))) {
    const source = join(root, 'packages', directory, 'pack-art')
    if (existsSync(source)) cpSync(source, join(packArtRoot, 'packages', directory, 'pack-art'), { recursive: true })
  }
  const packages = []
  for (const entry of entries) {
    const manifest = entry.manifest
    packages.push(await buildPackage(manifest))
  }
  writeFileSync(join(outputRoot, 'cartridges.json'), JSON.stringify({ version: 1, packages }, null, 2) + '\n')
  console.log('Built cartridges: ' + (packages.length ? packages.map(item => item.id).join(', ') : 'none'))
}

await main()
