import { z } from 'zod'
import {
  cartridgePackageFormatVersion, runtimeModeSchema, supportedRuntimeContractVersions, type RuntimeMode,
} from '../../cartridge-sdk/src/manifest.js'
import {
  controlRequestAllowedInMode, modeAllowsStateChanges, runtimeCommandActionSchema, runtimeMessageSchema,
  type RuntimeMessage, type RuntimeProtocolVersion,
} from './protocol.js'

export const cartridgePackageFileSchema = z.strictObject({
  url: z.string().min(1).max(400),
  integrity: z.string().min(1).max(200),
  bytes: z.number().int().nonnegative(),
  mediaType: z.string().min(1).max(120),
  role: z.enum(['entry', 'style', 'worker', 'resource']),
  key: z.string().min(1).max(64).optional(),
})
export type CartridgePackageFile = z.infer<typeof cartridgePackageFileSchema>

export const cartridgePackageSchema = z.strictObject({
  id: z.string().min(1).max(64),
  generation: z.string().regex(/^[a-f0-9]{8,64}$/),
  packageVersion: z.number().int().positive(),
  contractVersion: z.number().int().positive(),
  packageFormatVersion: z.number().int().positive(),
  supportedContractVersions: z.array(z.number().int().positive()).min(1),
  modes: z.array(runtimeModeSchema).min(2),
  entry: z.string().min(1).max(400),
  entryIntegrity: z.string().min(1).max(200),
  workers: z.record(z.string(), z.string()),
  styles: z.array(z.string()).min(1),
  resources: z.record(z.string(), z.strictObject({
    url: z.string().min(1).max(400),
    mediaType: z.string().min(1).max(120),
    integrity: z.string().min(1).max(200),
  })),
  files: z.array(cartridgePackageFileSchema).min(1),
})
export type CartridgePackage = z.infer<typeof cartridgePackageSchema>

export const cartridgeCatalogSchema = z.strictObject({
  version: z.literal(1),
  packages: z.array(cartridgePackageSchema),
})
export type CartridgeCatalog = z.infer<typeof cartridgeCatalogSchema>

export interface HostRuntimeVersions {
  contractVersions: readonly number[]
  packageFormatVersion: number
}

/**
 * A package is safe to activate only when it matches the host's runtime
 * contract and package format, and both sides declare a mutual contract.
 */
export function packageIsCompatible(pkg: CartridgePackage, host: HostRuntimeVersions): boolean {
  if (pkg.packageFormatVersion !== host.packageFormatVersion) return false
  if (!host.contractVersions.includes(pkg.contractVersion)) return false
  return pkg.supportedContractVersions.some(version => host.contractVersions.includes(version))
}

export const hostRuntimeVersions: HostRuntimeVersions = {
  contractVersions: supportedRuntimeContractVersions, packageFormatVersion: cartridgePackageFormatVersion,
}

/**
 * Contract version and runtime protocol version travel together. Contract 2
 * packages keep the embedded hint panel and speak protocol 2; contract 3
 * packages use the platform-owned hint panel and protocol 3. A new host accepts
 * both so cached contract-2 packages remain playable; a new package declares
 * only contract 3, so an older host rejects it before handshake.
 */
export function runtimeProtocolForContractVersion(contractVersion: number): RuntimeProtocolVersion | undefined {
  if (contractVersion === 2) return 2
  if (contractVersion === 3) return 3
  return undefined
}

export type RuntimeMessageRejection =
  | 'invalid' | 'wrong_instance' | 'wrong_attempt' | 'stale' | 'mode_not_allowed' | 'control_not_allowed'
  | 'protocol_not_allowed'

export type RuntimeMessageAcceptance =
  | { ok: true; message: RuntimeMessage }
  | { ok: false; reason: RuntimeMessageRejection }

/**
 * Validates runtime identity, attempt ownership, monotonic sequence numbers
 * and mode restrictions for one host instance. Duplicate, delayed, invalid
 * and cross-instance messages are rejected before the platform acts on them.
 */
export class RuntimeMessageGuard {
  private lastSeq = -1
  constructor(private readonly identity: {
    instanceId: string
    attemptId: string
    mode: RuntimeMode
    protocolVersion: RuntimeProtocolVersion
  }) {}

  accept(input: unknown): RuntimeMessageAcceptance {
    const parsed = runtimeMessageSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid' }
    const message = parsed.data
    if (message.instanceId !== this.identity.instanceId) return { ok: false, reason: 'wrong_instance' }
    if (message.attemptId !== this.identity.attemptId) return { ok: false, reason: 'wrong_attempt' }
    if (message.seq <= this.lastSeq) return { ok: false, reason: 'stale' }
    if (['checkpoint', 'result', 'milestone', 'newGame'].includes(message.type) &&
        !modeAllowsStateChanges(this.identity.mode)) {
      return { ok: false, reason: 'mode_not_allowed' }
    }
    if (message.type === 'prepared' && this.identity.mode !== 'seed-review') {
      return { ok: false, reason: 'mode_not_allowed' }
    }
    if (message.type === 'hint') {
      if (this.identity.protocolVersion < 3) return { ok: false, reason: 'protocol_not_allowed' }
      if (this.identity.mode !== 'gameplay' && this.identity.mode !== 'review') {
        return { ok: false, reason: 'mode_not_allowed' }
      }
    }
    if (message.type === 'controlRequest' &&
        !controlRequestAllowedInMode(message.action, this.identity.mode)) {
      return { ok: false, reason: 'control_not_allowed' }
    }
    this.lastSeq = message.seq
    return { ok: true, message }
  }
}

export function packageResourceBytes(files: ReadonlyMap<string, Uint8Array>, url: string): Uint8Array | undefined {
  return files.get(url)
}

/** A declared resource data URL is the only asset form the runtime receives. */
export function resourceDataUrl(bytes: Uint8Array, mediaType: string) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return 'data:' + mediaType + ';base64,' + btoa(binary)
}

export { runtimeCommandActionSchema }
