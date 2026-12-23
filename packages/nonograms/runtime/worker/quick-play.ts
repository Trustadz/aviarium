import { quickNonogram, type QuickDescriptor } from '../../src/contracts.js'

/**
 * The package's declared Nonogram Quick Play worker. It runs the same
 * deterministic generator as the browser and returns a prepared level keyed by
 * the request id so the runtime can match replies.
 */
type Request = QuickDescriptor & { id?: string }

interface WorkerScope {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage: (value: unknown) => void
}

const scope = self as unknown as WorkerScope

scope.onmessage = event => {
  const { id, ...descriptor } = event.data
  void quickNonogram(descriptor).then(
    level => scope.postMessage(level ? { id, level } : { id, error: 'generation_failed' }),
    (error: unknown) => scope.postMessage({
      id, error: error instanceof Error ? error.message : 'worker_failed',
    }),
  )
}
