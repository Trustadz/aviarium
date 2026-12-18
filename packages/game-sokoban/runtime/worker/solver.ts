import {
  parseSokobanContent, sokobanBoard, sokobanReplay, type SokobanContent, type SokobanDirection,
} from '../../src/board.js'
import { solveSokoban } from '../../src/solver.js'

interface Request {
  id: string
  content: SokobanContent
  history: readonly SokobanDirection[]
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage: (value: unknown) => void
}

const scope = self as unknown as WorkerScope

/**
 * Self-contained Sokoban computation worker. It is delivered by the platform
 * as package resource code and created from a Blob URL inside the opaque
 * runtime document. It never imports a same-origin URL.
 */
scope.onmessage = event => {
  const { id, content, history } = event.data
  try {
    const board = sokobanBoard(parseSokobanContent(content))
    const current = sokobanReplay(board, history)
    if (current.solved) {
      scope.postMessage({ id, status: 'solved', directions: [] })
      return
    }
    const solution = solveSokoban(board, { maxNodes: 400_000, initial: current.state })
    scope.postMessage({
      id,
      status: solution.status,
      directions: solution.status === 'solved' ? solution.directions : [],
    })
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'Sokoban solve failed.' })
  }
}
