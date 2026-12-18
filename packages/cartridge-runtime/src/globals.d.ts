import type { RuntimePackageMeta } from './protocol.js'

declare global {
  /** Injected by the cartridge package build from the game manifest. */
  const __CARTRIDGE_PACKAGE__: RuntimePackageMeta
}

export {}
