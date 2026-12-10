import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { offlineGames } from './game-assets.js'

const { version: appVersion } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

export default defineConfig({
  define: { 'import.meta.env.VITE_AVIARIUM_VERSION': JSON.stringify(appVersion) },
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), {
    name: 'aviarium-offline',
    generateBundle(_, bundle) {
      const names = Object.keys(bundle).sort()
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
      const gameAssets = Object.fromEntries(offlineGames.map(({ id, entries, workers }) => {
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
      const source = readFileSync(new URL('./sw.txt', import.meta.url), 'utf8')
      const publicDir = new URL('./public/', import.meta.url)
      const artwork = readdirSync(publicDir, { encoding: 'utf8', recursive: true })
        .filter(name => /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(name))
        .map(name => name.replaceAll('\\', '/')).sort()
      const hash = createHash('sha256').update(JSON.stringify({ names, artwork }) + source)
      for (const name of artwork) hash.update(readFileSync(new URL(name, publicDir)))
      const version = hash.digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source
        .replace('__VERSION__', version)
        .replace('__GAME_ASSETS__', JSON.stringify(gameAssets))
        .replace('__SHELL_ASSETS__', JSON.stringify([...shell, ...artwork].map(name => '/' + name))) })
    },
  }],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4173' } },
})
