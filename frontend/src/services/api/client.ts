import axios from "axios"
import type { InternalAxiosRequestConfig } from "axios"
import type { AuthSession } from "../../features/auth/authSession"
import { API_BASE_URL } from "../../shared/constants/api"

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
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
  const request = session.prepareRequest(config.signal as AbortSignal | undefined)
  config.authRequest = { session, generation: request.generation }
  config.headers.Authorization = request.authorization
  config.signal = request.signal
  return config
}, error => { throw error }, { synchronous: true })

apiClient.interceptors.response.use(
  (response) => {
    const request = (response.config as SessionConfig).authRequest
    if (request && !request.session.acceptResponse(request.generation)) throw new axios.CanceledError("Session ended")
    return response
  },
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const request = (error.config as SessionConfig | undefined)?.authRequest
      request?.session.acceptResponse(request.generation, 401)
    }
    return Promise.reject(error)
  }
)
