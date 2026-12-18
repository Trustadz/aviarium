import { generatedCartridges } from '../../packages/cartridge-sdk/src/generated.js'

/** Offline entries and workers come from the generated cartridge manifests. */
export const offlineGames = generatedCartridges.map(entry => ({
  id: entry.manifest.id,
  entries: [entry.manifest.runtime.entry.replace(/^apps\/web/, '')],
  workers: entry.manifest.runtime.workers.map(worker => worker.name),
}))
