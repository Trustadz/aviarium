import type { QuickPlayDescriptor } from '../../src/contracts.js'
import { generateQuickPuzzle } from '../../src/quick-play.js'

self.addEventListener('message', (event: MessageEvent<QuickPlayDescriptor & { id?: string }>) => {
  const { id, seed, difficulty, size } = event.data
  try {
    self.postMessage({ id, grid: generateQuickPuzzle(seed, difficulty, size) })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'worker_failed' })
  }
})
