import { assessZipContent } from '../../src/difficulty.js'
import { generateZipPuzzle } from '../../src/generation.js'
import type { ZipContent, ZipTier } from '../../src/rules.js'

/**
 * The package's declared Zip generation worker. It runs the same deterministic
 * generator and rater as the server and returns a board keyed by request id.
 */
interface Request {
  id?: string
  seed: string
  version: number
  rate?: boolean
}

interface Response {
  id?: string
  content?: ZipContent
  tier?: ZipTier
  error?: string
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage: (value: Response) => void
}

const scope = self as unknown as WorkerScope

scope.onmessage = event => {
  const { id, seed, version, rate } = event.data
  try {
    const puzzle = generateZipPuzzle(seed, version, Date.now() + 15_000)
    scope.postMessage({
      id, content: puzzle.content, ...(rate ? { tier: assessZipContent(puzzle.content).tier } : {}),
    })
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'worker_failed' })
  }
}
