import { quickNonogram, type NonogramLevel, type QuickDescriptor } from '../../../packages/nonograms/src/contracts.js'

interface WorkerScope {
  onmessage: ((event: MessageEvent<QuickDescriptor>) => void) | null
  postMessage: (value: unknown) => void
}

const scope = self as unknown as WorkerScope

scope.onmessage = event => {
  void quickNonogram(event.data).then(
    (level: NonogramLevel | undefined) => scope.postMessage({ level }),
    (error: unknown) => scope.postMessage({
      error: error instanceof Error ? error.message : 'Could not prepare a Quick Play puzzle.',
    }),
  )
}
