import type { AuthSession } from "../features/auth/authSession"
import { useState } from "react"
import { endpoints, notificationSummaryEndpoint } from "../shared/api/endpoints"
import type { NotificationSummary } from "../features/notifications/notificationsTypes"

const NOTIFICATIONS_BASE_API_URL = endpoints.notifications
const NOTIFICATIONS_API_URL = notificationSummaryEndpoint

function emptyNotificationSummary(): NotificationSummary {
  return {
    totalUnread: 0,
    counts: {
      pendingUserVerifications: 0,
      pendingPartRequests: 0,
      pendingMissingItemRequests: 0,
      pendingPurchaseRequests: 0,
      pendingReturnConfirmations: 0,
      informationalUpdates: 0,
    },
    pendingUserVerifications: 0,
    pendingPartRequests: 0,
    pendingMissingItemRequests: 0,
    pendingPurchaseRequests: 0,
    pendingReturnConfirmations: 0,
    informationalUpdates: 0,
    items: [],
  }
}

function normalizeNotificationSummary(summary: NotificationSummary) {
  const counts = {
    pendingUserVerifications:
      summary.counts?.pendingUserVerifications ??
      summary.pendingUserVerifications ??
      0,
    pendingPartRequests:
      summary.counts?.pendingPartRequests ?? summary.pendingPartRequests ?? 0,
    pendingMissingItemRequests:
      summary.counts?.pendingMissingItemRequests ??
      summary.pendingMissingItemRequests ??
      0,
    pendingPurchaseRequests:
      summary.counts?.pendingPurchaseRequests ??
      summary.pendingPurchaseRequests ??
      0,
    pendingReturnConfirmations:
      summary.counts?.pendingReturnConfirmations ??
      summary.pendingReturnConfirmations ??
      0,
    informationalUpdates:
      summary.counts?.informationalUpdates ?? summary.informationalUpdates ?? 0,
  }

  return {
    ...summary,
    counts,
    pendingUserVerifications: counts.pendingUserVerifications,
    pendingPartRequests: counts.pendingPartRequests,
    pendingMissingItemRequests: counts.pendingMissingItemRequests,
    pendingPurchaseRequests: counts.pendingPurchaseRequests,
    pendingReturnConfirmations: counts.pendingReturnConfirmations,
    informationalUpdates: counts.informationalUpdates,
    items: summary.items || [],
  }
}

export function useNotificationSummary(requestSession: AuthSession) {
  const [notificationSummary, setNotificationSummary] =
    useState<NotificationSummary>(emptyNotificationSummary())
  const apiFetch = requestSession.fetch

  async function loadNotificationSummary() {
    const isCurrent = requestSession.checkpoint()
    try {
      const response = await apiFetch(NOTIFICATIONS_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load notifications")
      }

      setNotificationSummary(
        normalizeNotificationSummary((await response.json()) as NotificationSummary)
      )
    } catch {
      if (!isCurrent()) return
      setNotificationSummary(emptyNotificationSummary())
    }
  }

  async function markAllNotificationsSeen() {
    const isCurrent = requestSession.checkpoint()
    try {
      const response = await apiFetch(`${NOTIFICATIONS_BASE_API_URL}/read-all`, {
        method: "PUT",
      })

      if (!response.ok) {
        throw new Error("Failed to mark notifications as seen")
      }

      setNotificationSummary(
        normalizeNotificationSummary((await response.json()) as NotificationSummary)
      )
    } catch {
      if (!isCurrent()) return
      await loadNotificationSummary()
    }
  }

  async function markNotificationSeen(notificationId: string) {
    const isCurrent = requestSession.checkpoint()
    try {
      const response = await apiFetch(
        `${NOTIFICATIONS_BASE_API_URL}/${notificationId}/read`,
        {
          method: "PUT",
        }
      )

      if (!response.ok) {
        throw new Error("Failed to mark notification as read")
      }

      setNotificationSummary(
        normalizeNotificationSummary((await response.json()) as NotificationSummary)
      )
    } catch {
      if (!isCurrent()) return
      await loadNotificationSummary()
    }
  }

  async function deleteNotification(notificationId: string) {
    const isCurrent = requestSession.checkpoint()
    try {
      const response = await apiFetch(
        `${NOTIFICATIONS_BASE_API_URL}/${notificationId}`,
        {
          method: "DELETE",
        }
      )

      if (!response.ok) {
        throw new Error("Failed to delete notification")
      }

      setNotificationSummary(
        normalizeNotificationSummary((await response.json()) as NotificationSummary)
      )
    } catch {
      if (!isCurrent()) return
      await loadNotificationSummary()
    }
  }

  async function clearReadNotifications() {
    const isCurrent = requestSession.checkpoint()
    try {
      const response = await apiFetch(
        `${NOTIFICATIONS_BASE_API_URL}/clear-read`,
        {
          method: "DELETE",
        }
      )

      if (!response.ok) {
        throw new Error("Failed to clear read notifications")
      }

      setNotificationSummary(
        normalizeNotificationSummary((await response.json()) as NotificationSummary)
      )
    } catch {
      if (!isCurrent()) return
      await loadNotificationSummary()
    }
  }

  return {
    notificationSummary,
    loadNotificationSummary,
    markAllNotificationsSeen,
    markNotificationSeen,
    deleteNotification,
    clearReadNotifications,
  }
}
