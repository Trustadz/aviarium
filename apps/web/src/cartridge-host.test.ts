import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { loadVerifiedPackage } from './cartridge-host.js'

class FakeCache {
  entries = new Map<string, Response>()
  async match(url: string) {
    const response = this.entries.get(url)
    return response ? response.clone() : undefined
  }
  async put(url: string, response: Response) {
    this.entries.set(url, response.clone())
  }
  async keys() { return [...this.entries.keys()].map(url => new Request(url)) }
}

class FakeCaches {
  stores = new Map<string, FakeCache>()
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache())
    return this.stores.get(name)!
  }
  async keys() { return [...this.stores.keys()] }
  async delete(name: string) { return this.stores.delete(name) }
}

const integrity = (text: string) => 'sha256-' + createHash('sha256').update(text).digest('base64')

function makePackage(generation: string, overrides: Record<string, unknown> = {}) {
  const base = '/cartridges/sokoban/' + generation + '/'
  const main = 'console.log("' + generation + '")'
  const style = '.runtime{}'
  const files = [
    { url: base + 'main.js', integrity: integrity(main), bytes: Buffer.byteLength(main),
      mediaType: 'text/javascript', role: 'entry' },
    { url: base + 'style.css', integrity: integrity(style), bytes: Buffer.byteLength(style),
      mediaType: 'text/css', role: 'style' },
  ]
  return {
    id: 'sokoban', generation, packageVersion: 1, contractVersion: 2, packageFormatVersion: 1,
    supportedContractVersions: [2], modes: ['gameplay', 'review'],
    entry: base + 'main.js', entryIntegrity: integrity(main), workers: {}, styles: [base + 'style.css'],
    resources: {}, files,
    ...overrides,
  }
}

async function putPackage(stores: FakeCaches, packageInfo: ReturnType<typeof makePackage>) {
  const cache = await stores.open('aviarium-game-sokoban-' + packageInfo.generation)
  for (const file of packageInfo.files) {
    const text = file.role === 'entry' ? 'console.log("' + packageInfo.generation + '")' : '.runtime{}'
    await cache.put(file.url, new Response(text))
  }
  await cache.put('/__cartridge-package', new Response(JSON.stringify(packageInfo)))
}

test('host keeps cached contract-2 packages playable while loading a contract-3 package', async () => {
  // Cached packages keep the embedded hint panel (contract 2); current
  // packages use the platform hint panel (contract 3). Both must be usable.
  const oldPackage = makePackage('aaaaaaaaaaaaaaaa')
  const currentPackage = makePackage('bbbbbbbbbbbbbbbb', { contractVersion: 3, supportedContractVersions: [3] })
  const stores = new FakeCaches()
  const originalCaches = globalThis.caches
  const originalFetch = globalThis.fetch
  globalThis.caches = stores as unknown as CacheStorage
  globalThis.fetch = async (input: RequestInfo | URL) => String(input) === '/cartridge-packages.json'
    ? new Response(JSON.stringify({ version: 1, packages: [currentPackage] }))
    : new Response('', { status: 404 })
  try {
    let downloads = 0
    const download = async () => { downloads += 1; return [] }
    await putPackage(stores, oldPackage)
    const older = await loadVerifiedPackage('sokoban', download)
    assert.equal(older.package.generation, oldPackage.generation)
    assert.ok(older.files.has(oldPackage.entry))
    assert.equal(downloads, 1, 'an older cached generation asks the worker for the current package')

    await putPackage(stores, currentPackage)
    const current = await loadVerifiedPackage('sokoban', download)
    assert.equal(current.package.generation, currentPackage.generation)
    assert.equal(downloads, 1, 'a preferred current generation does not download again')

    const currentCache = await stores.open('aviarium-game-sokoban-' + currentPackage.generation)
    await currentCache.put(currentPackage.entry, new Response('tampered'))
    const fallback = await loadVerifiedPackage('sokoban', download)
    assert.equal(fallback.package.generation, oldPackage.generation)
    assert.ok(fallback.files.has(oldPackage.entry))
    assert.equal(downloads, 2, 'a corrupt current generation falls back after an update attempt')
  } finally {
    globalThis.caches = originalCaches
    globalThis.fetch = originalFetch
  }
})

test('host refuses an incompatible or entirely missing package', async () => {
  const incompatible = makePackage('cccccccccccccccc', { packageFormatVersion: 2 })
  const stores = new FakeCaches()
  const originalCaches = globalThis.caches
  const originalFetch = globalThis.fetch
  globalThis.caches = stores as unknown as CacheStorage
  globalThis.fetch = async (input: RequestInfo | URL) => String(input) === '/cartridge-packages.json'
    ? new Response(JSON.stringify({ version: 1, packages: [incompatible] }))
    : new Response('', { status: 404 })
  try {
    await putPackage(stores, incompatible)
    await assert.rejects(() => loadVerifiedPackage('sokoban', async () => []), /cartridge_unavailable/)
    await assert.rejects(() => loadVerifiedPackage('missing', async () => []), /cartridge_unavailable/)
  } finally {
    globalThis.caches = originalCaches
    globalThis.fetch = originalFetch
  }
})
