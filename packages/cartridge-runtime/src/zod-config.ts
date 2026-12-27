import { z } from 'zod'

/**
 * Strict CSP pages block eval. Zod's optional JIT probe catches the thrown
 * `new Function("")` but the browser still reports a securitypolicyviolation.
 * Entry modules import this side-effect module first so validation stays
 * interpreter-only in the host, runtime packages and server.
 */
z.config({ jitless: true })
