import type { AccountRole } from '../../../packages/game-sdk/src/roles.js'
import { apiMessages, type ApiCode } from '../../../packages/game-sdk/src/api-messages.js'
import { formatMessage, gameErrorMessage } from './i18n.js'

export interface Account { id: string; name: string; role: AccountRole }
export type TestRole = AccountRole
export interface SessionAccount extends Account {
  expiresAt: string
  testRole?: TestRole
  avatar?: string | null
  pocketAvatar?: string | null
  customAvatar?: boolean
}
export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string, readonly game?: string) { super(message) }
}
export async function api<T>(url: string, init?: RequestInit, account?: string): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body) headers.set('Content-Type', 'application/json')
  if (account) headers.set('X-Aviarium-Account', account)
  const response = await fetch('/api' + url, { ...init, headers, cache: 'no-store' })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    const rawCode = typeof data.code === 'string' ? data.code : undefined
    const game = typeof data.game === 'string' ? data.game : undefined
    if (rawCode && game) {
      const values = data.values && typeof data.values === 'object'
        ? Object.fromEntries(Object.entries(data.values).map(([key, value]) => [key, String(value)])) : {}
      const text = gameErrorMessage(game, rawCode, values) ??
        (typeof data.error === 'string' ? data.error : apiMessages.server_error)
      throw new ApiError(response.status, text, rawCode, game)
    }
    const code = rawCode && Object.hasOwn(apiMessages, rawCode) ? rawCode as ApiCode : undefined
    const message = code && apiMessages[code]
    const text = message && /\{\w+\}/.test(message) ? formatMessage(message, data.values) : message
    throw new ApiError(response.status, text ?? data.error ?? 'The server could not process this request.', code)
  }
  return response.status === 204 ? undefined as T : response.json()
}
export const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) })
export const errorMessage = (error: unknown) => error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
  ? error.message : 'Something went wrong.'
