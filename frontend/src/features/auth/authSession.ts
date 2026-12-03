import type { AuthResponse, AuthUser } from "./authTypes"

export const sessionExpiredMessage = "Your session has expired. Please log in again."
const tokenKey = "stockdashboard_token", userKey = "stockdashboard_user"

export function clearStoredSession(storage: Pick<Storage, "removeItem">) {
  storage.removeItem(tokenKey)
  storage.removeItem(userKey)
}

export function readStoredSession(storage: Pick<Storage, "getItem" | "removeItem">): AuthResponse | null {
  try {
    const accessToken = storage.getItem(tokenKey)
    const user = JSON.parse(storage.getItem(userKey) || "null") as AuthUser | null
    if (accessToken && user && Number.isInteger(user.id) && user.id > 0 && typeof user.email === "string" && typeof user.role === "string") return { accessToken, user }
  } catch { /* Corrupt local session is treated as signed out. */ }
  clearStoredSession(storage)
  return null
}

export function saveStoredSession(storage: Pick<Storage, "setItem">, session: AuthResponse) {
  storage.setItem(tokenKey, session.accessToken)
  storage.setItem(userKey, JSON.stringify(session.user))
}

function tokenExpiry(token: string): number | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    const { exp } = JSON.parse(atob(payload))
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null
  } catch { return null }
}

/** A client-session boundary shared by the existing Fetch and Axios stacks. */
export class AuthSession {
  private token: string
  private onUnauthorized: () => void
  private controller = new AbortController()
  private active = true
  private invalidated = false
  private generation = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(token: string, onUnauthorized: () => void) {
    this.token = token
    this.onUnauthorized = onUnauthorized
  }

  activate() {
    if (this.invalidated) return
    // React StrictMode replays effect setup/cleanup on the same component.
    if (!this.active) {
      this.controller = new AbortController()
      this.active = true
    }
    const expiry = tokenExpiry(this.token)
    if (expiry !== null) {
      if (expiry <= Date.now()) this.unauthorized(this.generation)
      else {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => this.unauthorized(this.generation), Math.min(expiry - Date.now(), 2_147_483_647))
      }
    }
  }

  dispose() {
    this.active = false
    this.generation += 1
    clearTimeout(this.timer)
    this.controller.abort()
  }

  beginRequest() {
    if (!this.active) throw new DOMException("Session ended", "AbortError")
    return { token: this.token, signal: this.controller.signal, generation: this.generation }
  }

  prepareRequest(signal?: AbortSignal | null) {
    const request = this.beginRequest()
    return {
      ...request,
      authorization: `Bearer ${request.token}`,
      signal: signal ? AbortSignal.any([signal, request.signal]) : request.signal,
    }
  }

  acceptResponse(generation: number, status?: number) {
    if (!this.isCurrent(generation)) return false
    if (status === 401) this.unauthorized(generation)
    return true
  }

  checkpoint() {
    const generation = this.generation
    return () => this.isCurrent(generation)
  }

  isCurrent(generation: number) { return this.active && generation === this.generation }

  unauthorized(generation: number) {
    if (!this.isCurrent(generation)) return
    this.invalidated = true
    this.dispose()
    this.onUnauthorized()
  }

  fetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
    const request = this.prepareRequest(options.signal), headers = new Headers(options.headers)
    headers.set("Authorization", request.authorization)
    const response = await fetch(url, { ...options, headers, signal: request.signal })
    if (!this.acceptResponse(request.generation, response.status)) throw new DOMException("Session ended", "AbortError")
    return response
  }
}
