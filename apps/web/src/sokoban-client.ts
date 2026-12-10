import { sokobanBoard, sokobanQuickDeadlock, type SokobanContent, type SokobanState } from '../../../packages/game-sokoban/src/board.js'

type DeadlockStatus = 'deadlock' | 'open' | 'inconclusive'

interface Pending {
  resolve: (status: DeadlockStatus) => void
  timer: number
}

let worker: Worker | undefined
let nextId = 1
const pending = new Map<number, Pending>()

function getWorker(): Worker | undefined {
  if (worker || typeof Worker === 'undefined') return worker
  try {
    worker = new Worker(new URL('./sokoban-worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (event: MessageEvent<{ id: number; status: DeadlockStatus }>) => {
      const request = pending.get(event.data.id)
      if (!request) return
      window.clearTimeout(request.timer)
      pending.delete(event.data.id)
      request.resolve(event.data.status)
    })
    worker.addEventListener('error', () => {
      for (const request of pending.values()) {
        window.clearTimeout(request.timer)
        request.resolve('inconclusive')
      }
      pending.clear()
      worker = undefined
    })
  } catch {
    worker = undefined
  }
  return worker
}

/**
 * Prove a deadlock without blocking the play surface. The quick corner test is
 * synchronous; the bounded solver runs in a worker. A timeout is inconclusive
 * and must never be shown as a deadlock.
 */
export function proveSokobanDeadlockAsync(content: SokobanContent, state: SokobanState,
  timeoutMs = 1800): Promise<DeadlockStatus> {
  try {
    const board = sokobanBoard(content)
    if (sokobanQuickDeadlock(board, state)) return Promise.resolve('deadlock')
  } catch {
    return Promise.resolve('inconclusive')
  }
  const target = getWorker()
  if (!target) return Promise.resolve('inconclusive')
  const id = nextId++
  return new Promise(resolve => {
    const timer = window.setTimeout(() => {
      pending.delete(id)
      resolve('inconclusive')
    }, timeoutMs)
    pending.set(id, { resolve, timer })
    target.postMessage({ id, kind: 'deadlock', content, state })
  })
}
