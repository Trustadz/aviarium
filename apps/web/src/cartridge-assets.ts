/**
 * Vite resolves every declared artwork reference to an emitted URL. The
 * manifest stores the repository path; this is the only place that turns a
 * path into a browser URL, so no game imports its own platform artwork.
 */
const artwork = import.meta.glob([
  '/src/art/**/*.{avif,gif,jpg,jpeg,png,svg,webp}',
], { eager: true, query: '?url', import: 'default' }) as Record<string, string>

export function cartridgeAsset(path: string): string {
  const key = path.replace(/^apps\/web/, '')
  const url = artwork[key]
  if (!url) throw new Error('cartridge_asset_missing: ' + path)
  return url
}
