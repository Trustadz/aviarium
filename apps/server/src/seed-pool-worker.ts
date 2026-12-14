import { parentPort } from 'node:worker_threads'
import { pool } from './config.js'
import { gameRegistry } from './game-registry.js'
import { configureSeedPoolRegistry, runSeedPools } from './seed-pools.js'

/**
 * Seed-pool filling and difficulty grading are expensive. Run them on a
 * dedicated worker so a long fill never blocks HTTP request handling on the
 * main thread.
 */
const stop = new AbortController()
parentPort?.once('message', message => {
  if (message === 'stop') stop.abort()
})
configureSeedPoolRegistry(gameRegistry)
try {
  await runSeedPools(gameRegistry, stop.signal)
} catch (error) {
  console.error('Seed pool worker failed', error)
} finally {
  await pool.end()
}
