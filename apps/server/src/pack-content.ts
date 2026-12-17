import { authoringPack, maxPackManifestBytes, packImageBytes, upgradePackDocument,
  type PackDocument } from '../../../packages/game-sdk/src/packs.js'
import type { GamePacks } from './game-runtime.js'
import { HttpError } from './auth.js'

const assetTypes = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const
type AssetExtension = keyof typeof assetTypes

function readImage(image: string) {
  const [prefix, content] = image.split(',', 2)
  const bytes = Buffer.from(content, 'base64')
  const extension = (Object.keys(assetTypes) as AssetExtension[]).find(ext => prefix === 'data:' + assetTypes[ext] + ';base64')
  const valid = extension === 'png' ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : extension === 'jpg' ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
      : extension === 'webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (!extension || bytes.length > packImageBytes || !valid)
    throw new HttpError(422, 'pack_art_invalid')
  return { bytes, extension }
}

export function readPackDraft(game: GamePacks, input: unknown) {
  const draft = game.readDraft(upgradePackDocument(input))
  if (draft.cover) readImage(draft.cover)
  for (const chapter of draft.chapters) {
    if (chapter.cover) readImage(chapter.cover)
    if (chapter.background) readImage(chapter.background)
  }
  const data = authoringPack(draft)
  packManifest(game, data)
  return data
}

export function packManifest(game: GamePacks, data: PackDocument) {
  const manifest = Buffer.from(JSON.stringify(game.readManifest(data)))
  if (manifest.length > maxPackManifestBytes) throw new HttpError(413, 'pack_upload_limit')
  return manifest
}
