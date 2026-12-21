import {
  cartridgeCatalogSchema, cartridgePackageSchema, type CartridgePackage,
} from '../../../packages/cartridge-runtime/src/index.js'

function base64(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < view.length; index += chunk) {
    binary += String.fromCharCode(...view.subarray(index, index + chunk))
  }
  return btoa(binary)
}

async function verify(bytes: ArrayBuffer, file: CartridgePackage['files'][number]) {
  if (bytes.byteLength !== file.bytes) throw new Error('cartridge_integrity')
  if (!crypto.subtle) throw new Error('crypto_unavailable')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  if ('sha256-' + base64(digest) !== file.integrity) throw new Error('cartridge_integrity')
}

async function validCache(cache: Cache, packageInfo: CartridgePackage) {
  const meta = await cache.match('/__cartridge-package')
  if (!meta) return false
  const stored = cartridgePackageSchema.parse(JSON.parse(await meta.text()))
  if (stored.id !== packageInfo.id || stored.generation !== packageInfo.generation) return false
  for (const file of packageInfo.files) {
    const response = await cache.match(file.url)
    if (!response) return false
    await verify(await response.arrayBuffer(), file)
  }
  return true
}

/**
 * Vite development has no service worker. Download the same verified package
 * into the same Cache Storage shape the production loader and worker use, so
 * the runtime runs against the real package and verification path.
 */
export async function downloadDevPackage(gameId: string): Promise<string[]> {
  if (!('caches' in globalThis)) throw new Error('cartridge_unavailable')
  const catalogResponse = await fetch('/cartridge-packages.json', { cache: 'no-store' })
  if (!catalogResponse.ok) throw new Error('cartridge_unavailable')
  const catalog = cartridgeCatalogSchema.parse(await catalogResponse.json())
  const packageInfo = catalog.packages.find(item => item.id === gameId)
  if (!packageInfo) throw new Error('cartridge_unavailable')
  const cacheName = 'aviarium-game-' + gameId + '-' + packageInfo.generation
  const cache = await caches.open(cacheName)
  if (await validCache(cache, packageInfo).catch(() => false)) {
    await retireOther(gameId, cacheName)
    return [gameId]
  }
  const downloaded = await Promise.all(packageInfo.files.map(async file => {
    const response = await fetch(file.url, { cache: 'no-store' })
    if (!response.ok) throw new Error('cartridge_unavailable')
    const bytes = await response.arrayBuffer()
    await verify(bytes, file)
    return { file, bytes }
  }))
  await caches.delete(cacheName)
  const fresh = await caches.open(cacheName)
  await fresh.put('/__cartridge-package', new Response(JSON.stringify(packageInfo), {
    headers: { 'Content-Type': 'application/json' },
  }))
  for (const { file, bytes } of downloaded) {
    await fresh.put(file.url, new Response(bytes, { headers: { 'Content-Type': file.mediaType } }))
  }
  await retireOther(gameId, cacheName)
  return [gameId]
}

async function retireOther(gameId: string, current: string) {
  const prefix = 'aviarium-game-' + gameId + '-'
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && name !== current) await caches.delete(name)
  }
}
