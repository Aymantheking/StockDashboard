import axios from "axios"
import type { InternalAxiosRequestConfig } from "axios"
import type { AuthSession } from "../../features/auth/authSession"
import { DEFAULT_API_URL } from "../../shared/constants/api"

const apiUrl = import.meta.env.VITE_API_URL || DEFAULT_API_URL

export const apiClient = axios.create({
  baseURL: apiUrl.replace(/\/+$/, ""),
  headers: {
    "Content-Type": "application/json",
  },
})

let activeSession: AuthSession | null = null
type SessionConfig = InternalAxiosRequestConfig & {
  authRequest?: { session: AuthSession; generation: number }
}

export function configureApiClient(session: AuthSession) {
  activeSession = session
  return () => { if (activeSession === session) activeSession = null }
}

apiClient.interceptors.request.use((config: SessionConfig) => {
  const session = activeSession
  if (!session) throw new axios.CanceledError("Authentication required")
  const request = session.beginRequest()
  config.authRequest = { session, generation: request.generation }
  config.headers.Authorization = `Bearer ${request.token}`
  config.signal = config.signal ? AbortSignal.any([config.signal as AbortSignal, request.signal]) : request.signal
  return config
}, error => { throw error }, { synchronous: true })

apiClient.interceptors.response.use(
  (response) => {
    const request = (response.config as SessionConfig).authRequest
    if (request && !request.session.isCurrent(request.generation)) throw new axios.CanceledError("Session ended")
    return response
  },
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const request = (error.config as SessionConfig | undefined)?.authRequest
      request?.session.unauthorized(request.generation)
    }
    return Promise.reject(error)
  }
)
