import { useCallback, useEffect, useRef, useState } from 'react'
import { accountRoles } from '../../../packages/game-sdk/src/roles.js'
import { api, json, type SessionAccount } from './api.js'

const sessionKey = 'aviarium:session'
const localPlayKey = 'aviarium:local-play'
const testEnvironmentKey = 'aviarium:test-environment'
interface SessionStatus {
  user: SessionAccount | null
  signIn: boolean
  loginEnabled?: boolean
  testEnvironment?: boolean
}

function canPlayLocally() { return localStorage.getItem(localPlayKey) === 'true' }
function cachedTestEnvironment() {
  try { return localStorage.getItem(testEnvironmentKey) === 'true' } catch { return false }
}
const validUntil = (account: SessionAccount) => Date.parse(account.expiresAt)

function cachedSession(): SessionAccount | undefined {
  try {
    const account: SessionAccount | null = JSON.parse(localStorage.getItem(sessionKey) ?? 'null')
    if (account && typeof account.id === 'string' && typeof account.name === 'string' &&
        accountRoles.includes(account.role) && validUntil(account) > Date.now()) return account
  } catch { /* Ignore invalid cached session metadata. */ }
}

export function useSession() {
  const [account, setAccount] = useState<SessionAccount>()
  const [localPlay, setLocalPlay] = useState(false)
  const [checking, setChecking] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)
  const [signIn, setSignIn] = useState<boolean>()
  const [testEnvironment, setTestEnvironment] = useState(cachedTestEnvironment)
  const request = useRef<AbortController | undefined>(undefined)

  const forget = useCallback(() => {
    request.current?.abort()
    localStorage.removeItem(sessionKey)
    setAccount(undefined)
    setChecking(false)
  }, [])

  const refresh = useCallback(async () => {
    request.current?.abort()
    const pending = new AbortController()
    request.current = pending
    setOnline(navigator.onLine)
    if (!navigator.onLine) {
      const local = canPlayLocally()
      setLocalPlay(local)
      setAccount(local ? undefined : cachedSession())
      setTestEnvironment(cachedTestEnvironment())
      setChecking(false)
      return
    }
    let timedOut = false
    const timeout = setTimeout(() => { timedOut = true; pending.abort() }, 4000)
    try {
      let result = await api<SessionStatus>('/me', { signal: pending.signal })
      if (result.testEnvironment && !result.user && !pending.signal.aborted) {
        await api('/auth/test-role', { ...json('POST', { role: 'user' }), signal: pending.signal })
        result = await api<SessionStatus>('/me', { signal: pending.signal })
      }
      if (pending.signal.aborted) return
      setSignIn(result.signIn)
      setTestEnvironment(Boolean(result.testEnvironment))
      localStorage.setItem(testEnvironmentKey, String(Boolean(result.testEnvironment)))
      const local = !result.testEnvironment && result.loginEnabled === false
      setLocalPlay(local)
      if (local) localStorage.setItem(localPlayKey, 'true')
      else localStorage.removeItem(localPlayKey)
      const verified = !local && result.user && validUntil(result.user) > Date.now() ? result.user : undefined
      if (verified) localStorage.setItem(sessionKey, JSON.stringify(verified))
      else localStorage.removeItem(sessionKey)
      setAccount(verified)
    } catch (error) {
      if (!pending.signal.aborted || timedOut) {
        const offline = timedOut || !navigator.onLine ||
          error instanceof TypeError || (error instanceof DOMException && error.name === 'AbortError')
        if (offline) {
          setOnline(false)
          const local = canPlayLocally()
          setLocalPlay(local)
          setAccount(local ? undefined : cachedSession())
          setTestEnvironment(cachedTestEnvironment())
        } else {
          setAccount(undefined)
        }
      }
    } finally {
      clearTimeout(timeout)
      if (!pending.signal.aborted || timedOut) setChecking(false)
    }
  }, [])

  useEffect(() => {
    const connectivityChanged = () => { void refresh() }
    const visibilityChanged = () => { if (!document.hidden) void refresh() }
    const identityChanged = (event: StorageEvent) => {
      if (event.key !== sessionKey && event.key !== localPlayKey && event.key !== null) return
      setAccount(undefined)
      setLocalPlay(false)
      void refresh()
    }
    window.addEventListener('online', connectivityChanged)
    window.addEventListener('offline', connectivityChanged)
    window.addEventListener('storage', identityChanged)
    document.addEventListener('visibilitychange', visibilityChanged)
    void refresh()
    return () => {
      request.current?.abort()
      window.removeEventListener('online', connectivityChanged)
      window.removeEventListener('offline', connectivityChanged)
      window.removeEventListener('storage', identityChanged)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [refresh])

  useEffect(() => {
    if (!account) return
    const expiry = setTimeout(forget, Math.max(0, validUntil(account) - Date.now()))
    return () => clearTimeout(expiry)
  }, [account, forget])

  return { account, localPlay, checking, online, signIn, testEnvironment, refresh, forget }
}
