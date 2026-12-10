import { parseSokobanContent, sokobanBoard, type SokobanState } from '../../../packages/game-sokoban/src/board.js'
import { proveSokobanDeadlock } from '../../../packages/game-sokoban/src/solver.js'

interface DeadlockRequest {
  id: number
  kind: 'deadlock'
  content: unknown
  state: SokobanState
}

self.addEventListener('message', (event: MessageEvent<DeadlockRequest>) => {
  const request = event.data
  if (!request || request.kind !== 'deadlock') return
  let status: 'deadlock' | 'open' | 'inconclusive' = 'inconclusive'
  try {
    const content = parseSokobanContent(request.content)
    const board = sokobanBoard(content)
    status = proveSokobanDeadlock(board, request.state, { maxNodes: 120_000, maxMs: 900 })
  } catch {
    status = 'inconclusive'
  }
  self.postMessage({ id: request.id, status })
})
