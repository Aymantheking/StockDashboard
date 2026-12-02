import { startTransition, useCallback, useEffect, useRef, useState } from "react"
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
  const notificationObserver = useRef<MutationObserver | undefined>(undefined)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => localStorage.getItem("stockdashboard_sidebar_collapsed") === "true"
  )

  useEffect(() => {
    localStorage.setItem(
      "stockdashboard_sidebar_collapsed",
      String(isSidebarCollapsed)
    )
  }, [isSidebarCollapsed])

  const cancelNotificationScroll = useCallback(() => {
    window.clearTimeout(notificationScroll.current)
    notificationObserver.current?.disconnect()
  }, [])
  useEffect(() => cancelNotificationScroll, [cancelNotificationScroll])

  const navigate = useCallback((page: string) => {
    cancelNotificationScroll()
    startTransition(() => setActivePage(page))
  }, [cancelNotificationScroll])

  function handleNotificationNavigate(item: NotificationItemSummary) {
    if (!item.isRead) {
      void markNotificationSeen(item.id)
    }
    setIsNotificationOpen(false)
    startTransition(() => {
      setActivePage(item.targetPage)
      setHighlightTarget({
        targetPage: item.targetPage,
        targetSection: item.targetSection,
        targetId: item.targetId,
      })
    })

    cancelNotificationScroll()
    let scrolledToSection = false
    function scrollToTarget() {
      const targetElement =
        item.targetId !== undefined
          ? document.getElementById(
            `${item.targetSection || item.targetPage}-${item.targetId}`
          )
          : null
      const sectionElement = item.targetSection
        ? document.getElementById(item.targetSection)
        : document.getElementById(item.targetPage)

      if (targetElement) {
        targetElement.scrollIntoView({ behavior: "smooth", block: "center" })
        return true
      }
      if (sectionElement && !scrolledToSection) {
        sectionElement.scrollIntoView({ behavior: "smooth", block: "center" })
        scrolledToSection = true
      }
      return scrolledToSection && item.targetId === undefined
    }
    notificationScroll.current = window.setTimeout(() => {
      if (scrollToTarget()) return
      const observer = new MutationObserver(() => {
        if (scrollToTarget()) cancelNotificationScroll()
      })
      observer.observe(document.body, { childList: true, subtree: true })
      notificationObserver.current = observer
      notificationScroll.current = window.setTimeout(cancelNotificationScroll, 5000)
    }, 100)
  }

  function toggleNotifications() {
    setIsNotificationOpen(!isNotificationOpen)
  }

  return {
    activePage,
    setActivePage: navigate,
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
