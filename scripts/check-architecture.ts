import { fileURLToPath } from 'node:url'
import { architectureConfig } from '../packages/cartridge-sdk/src/architecture-config.js'
import { repositoryBoundaryReport } from '../packages/cartridge-sdk/src/boundary.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const report = repositoryBoundaryReport(root, architectureConfig)
if (report.violations.length) {
  for (const violation of report.violations) {
    console.error(`[${violation.rule}] ${violation.file}: ${violation.message}`)
  }
  console.error(`Architecture boundary check failed with ${report.violations.length} violation(s).`)
  process.exitCode = 1
} else {
  console.log(`Architecture boundary check passed: ${report.files} files and ${report.edges} imports.`)
}
