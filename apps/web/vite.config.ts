import { createHash } from 'node:crypto'
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { offlineGames } from './game-assets.js'

const { version: appVersion } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

interface CartridgePackage {
  id: string
  generation: string
  entry: string
  files: { url: string; integrity: string; bytes: number; mediaType: string; role: string }[]
}

function cartridgePackages(): Record<string, CartridgePackage> {
  const path = new URL('../../dist/cartridges/cartridges.json', import.meta.url)
  if (!existsSync(path)) return {}
  const data = JSON.parse(readFileSync(path, 'utf8')) as { packages: CartridgePackage[] }
  return Object.fromEntries(data.packages.map(item => [item.id, item]))
}

export default defineConfig({
  define: { 'import.meta.env.VITE_AVIARIUM_VERSION': JSON.stringify(appVersion) },
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), {
    name: 'aviarium-offline',
    configureServer(server) {
      const types: Record<string, string | undefined> = {
        '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
        '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
      }
      server.middlewares.use('/cartridge-packages.json', (_request, response) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Cache-Control', 'no-store')
        response.end(JSON.stringify({ version: 1, packages: Object.values(cartridgePackages()) }))
      })
      server.middlewares.use('/cartridges', (request, response, next) => {
        try {
          const base = new URL('../../dist/cartridges/', import.meta.url)
          const relative = decodeURIComponent((request.url ?? '').split('?')[0] ?? '').replace(/^\/+/, '')
          const target = new URL(relative, base)
          if (!target.pathname.startsWith(base.pathname) || !existsSync(target) || !statSync(target).isFile()) {
            next()
            return
          }
          response.setHeader('Content-Type', types[target.pathname.slice(target.pathname.lastIndexOf('.'))] ??
            'application/octet-stream')
          response.setHeader('Cache-Control', 'no-store')
          createReadStream(target).pipe(response)
        } catch {
          next()
        }
      })
    },
    generateBundle(_, bundle) {
      const names = Object.keys(bundle).sort()
      const packages = cartridgePackages()
      function assets(roots: string[]) {
        const files = new Set<string>()
        function visit(name: string) {
          if (files.has(name) || !bundle[name]) return
          files.add(name)
          const chunk = bundle[name]
          if (chunk.type === 'chunk') {
            chunk.imports.forEach(visit)
            chunk.viteMetadata?.importedCss.forEach(visit)
            chunk.viteMetadata?.importedAssets.forEach(visit)
          }
        }
        roots.forEach(visit)
        return files
      }
      const shell = assets(names.filter(name => {
        const chunk = bundle[name]
        return chunk.type === 'chunk' && chunk.isEntry
      }))
      const gameAssets = Object.fromEntries(offlineGames.filter(({ id }) => !Object.hasOwn(packages, id))
        .map(({ id, entries, workers }) => {
          const roots = entries.map(entry => {
            const name = names.find(name => {
              const chunk = bundle[name]
              return chunk.type === 'chunk' &&
                (chunk.facadeModuleId?.endsWith(entry) || Object.keys(chunk.modules).some(module => module.endsWith(entry)))
            })
            if (!name) throw new Error('Missing offline entry for ' + id + ': ' + entry)
            return name
          })
          const files = assets(roots)
          for (const entry of workers) {
            const worker = names.find(name => name.startsWith('assets/' + entry + '-') && name.endsWith('.js'))
            if (!worker) throw new Error('Missing offline worker for ' + id + ': ' + entry)
            files.add(worker)
          }
          return [id, [...files].filter(name => !shell.has(name)).map(name => '/' + name)]
        }))
      const metadata = { version: 1, packages: Object.values(packages) }
      this.emitFile({
        type: 'asset', fileName: 'cartridge-packages.json',
        source: JSON.stringify(metadata),
      })
      const source = readFileSync(new URL('./sw.txt', import.meta.url), 'utf8')
      const publicDir = new URL('./public/', import.meta.url)
      const artwork = readdirSync(publicDir, { encoding: 'utf8', recursive: true })
        .filter(name => /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(name))
        .map(name => name.replaceAll('\\', '/')).sort()
      const hash = createHash('sha256').update(JSON.stringify({
        names, artwork, packages: metadata,
      }) + source)
      for (const name of artwork) hash.update(readFileSync(new URL(name, publicDir)))
      for (const item of Object.values(packages)) hash.update(JSON.stringify(item))
      const version = hash.digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source
        .replace('__VERSION__', version)
        .replace('__GAME_ASSETS__', JSON.stringify(gameAssets))
        .replace('__CARTRIDGE_PACKAGES__', JSON.stringify(packages))
        .replace('__SHELL_ASSETS__', JSON.stringify([...shell, ...artwork, 'cartridge-packages.json'].map(name =>
          name.startsWith('/') ? name : '/' + name))) })
    },
    closeBundle() {
      const source = new URL('../../dist/cartridges/', import.meta.url)
      if (!existsSync(source)) return
      const target = new URL('../../dist/web/cartridges/', import.meta.url)
      mkdirSync(target, { recursive: true })
      for (const entry of readdirSync(source, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        cpSync(new URL(entry.name + '/', source), new URL(entry.name + '/', target), { recursive: true })
      }
    },
  }],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4173' } },
})
