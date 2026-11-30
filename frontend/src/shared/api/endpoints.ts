import { API_BASE_URL } from "../constants/api"

export const endpoints = {
  office: `${API_BASE_URL}/office`,
  analyticsSummary: `${API_BASE_URL}/analytics/summary`,
  auth: `${API_BASE_URL}/auth`,
  collaborators: `${API_BASE_URL}/collaborators`,
  missingItemRequests: `${API_BASE_URL}/missing-item-requests`,
  notifications: `${API_BASE_URL}/notifications`,
  parts: `${API_BASE_URL}/parts`,
  purchases: `${API_BASE_URL}/purchases`,
  requests: `${API_BASE_URL}/requests`,
  reservations: `${API_BASE_URL}/reservations`,
  settings: `${API_BASE_URL}/settings`,
  suppliers: `${API_BASE_URL}/suppliers`,
  users: `${API_BASE_URL}/users`,
} as const

export const notificationSummaryEndpoint = `${endpoints.notifications}/summary`
