import { useEffect, useRef, useState } from "react"
import type {
  NotificationItemSummary,
  NotificationSummary,
} from "../features/notifications/notificationsTypes"

export function useAppNavigation(markNotificationSeen: (id: string) => Promise<void>) {
  const [activePage, setActivePage] = useState("Dashboard")
  const [highlightTarget, setHighlightTarget] = useState<{
    targetPage: string
    targetSection?: string
    targetId?: number
  } | null>(null)
  const [isNotificationOpen, setIsNotificationOpen] = useState(false)
  const notificationScroll = useRef<number | undefined>(undefined)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => localStorage.getItem("stockdashboard_sidebar_collapsed") === "true"
  )

  useEffect(() => {
    localStorage.setItem(
      "stockdashboard_sidebar_collapsed",
      String(isSidebarCollapsed)
    )
  }, [isSidebarCollapsed])

  useEffect(() => () => window.clearTimeout(notificationScroll.current), [])

  function handleNotificationNavigate(item: NotificationItemSummary) {
    if (!item.isRead) {
      void markNotificationSeen(item.id)
    }
    setActivePage(item.targetPage)
    setIsNotificationOpen(false)
    setHighlightTarget({
      targetPage: item.targetPage,
      targetSection: item.targetSection,
      targetId: item.targetId,
    })

    window.clearTimeout(notificationScroll.current)
    notificationScroll.current = window.setTimeout(() => {
      const targetElement =
        item.targetId !== undefined
          ? document.getElementById(
            `${item.targetSection || item.targetPage}-${item.targetId}`
          )
          : null
      const sectionElement = item.targetSection
        ? document.getElementById(item.targetSection)
        : document.getElementById(item.targetPage)

      const destination = targetElement || sectionElement
      destination?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 100)
  }

  function toggleNotifications() {
    setIsNotificationOpen(!isNotificationOpen)
  }

  return {
    activePage,
    setActivePage,
    highlightTarget,
    isNotificationOpen,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    handleNotificationNavigate,
    toggleNotifications,
  }
}

export function getSidebarBadgeCounts(summary: NotificationSummary) {
  const counts = summary.counts
  const requestsCount =
    counts.pendingPartRequests +
    counts.pendingMissingItemRequests +
    counts.pendingReturnConfirmations

  return {
    Requests: requestsCount,
    Settings: counts.pendingUserVerifications,
    Purchase: counts.pendingPurchaseRequests,
    "My Requests": summary.totalUnread,
  }
}
