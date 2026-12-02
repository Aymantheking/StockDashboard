import { getSidebarBadgeCounts, useAppNavigation } from "./useAppNavigation"
import { useNotificationSummary } from "./useNotificationSummary"
import { useProcurementData } from "./useProcurementData"
import { useSettingsData } from "./useSettingsData"
import { useStockData } from "./useStockData"
import {
  AuthSession,
  clearStoredSession,
  readStoredSession,
  saveStoredSession,
  sessionExpiredMessage,
} from "../features/auth/authSession"
import { lazy, Suspense, useEffect, useEffectEvent, useState } from "react"
import { PageLoadBoundary } from "./PageLoadBoundary"
import "../features/office/office.css"
import "../features/office/officeRefinement.css"
import "../features/office/officeWorkflow.css"
import { endpoints } from "../shared/api/endpoints"
import { hasRole } from "../shared/utils/permissions"
import type { MissingItemRequest, PartRequest } from "../features/requests/requestsTypes"
import type { AnalyticsSummary } from "../features/analytics/analyticsTypes"
import type { AuthResponse, AuthUser } from "../features/auth/authTypes"
import { LoginPage } from "../features/auth/LoginPage"
import { DashboardPage as Dashboard } from "../features/dashboard/DashboardPage"
import {
  NotificationsDropdown as NotificationDropdown,
} from "../features/notifications/NotificationsDropdown"
import { AppLayout } from "./layout/AppLayout"
import { Header } from "./layout/Header"
import { Sidebar } from "./layout/Sidebar"
import { SidebarSection as SidebarNavigation } from "./layout/SidebarSection"
import { getVisiblePages, officePages } from "./routes"
import { configureApiClient } from "../services/api/client"
import { requestApi } from "../services/api/requestApi"

const PurchasesPage = lazy(() => import("../features/purchases/PurchasesPage").then(module => ({ default: module.PurchasesPage })))
const InventoryPage = lazy(() => import("../features/inventory/InventoryPage").then(module => ({ default: module.InventoryPage })))
const Collaborators = lazy(() => import("../features/collaborators/CollaboratorsPage").then(module => ({ default: module.CollaboratorsPage })))
const SuppliersPage = lazy(() => import("../features/suppliers/SuppliersPage").then(module => ({ default: module.SuppliersPage })))
const SettingsPage = lazy(() => import("../features/settings/SettingsPage").then(module => ({ default: module.SettingsPage })))
const RequestsPage = lazy(() => import("../features/requests/RequestsPage").then(module => ({ default: module.RequestsPage })))
const MyRequestsPage = lazy(() => import("../features/requests/MyRequestsPage").then(module => ({ default: module.MyRequestsPage })))
const ReservationsPage = lazy(() => import("../features/reservations/ReservationsPage").then(module => ({ default: module.ReservationsPage })))
const Analytics = lazy(() => import("../features/analytics/AnalyticsPage").then(module => ({ default: module.AnalyticsPage })))
const OfficeManagementPage = lazy(() => import("../features/office/OfficeManagementPage").then(module => ({ default: module.OfficeManagementPage })))

const ANALYTICS_API_URL = endpoints.analyticsSummary

function App() {
  const [session, setSession] = useState<AuthResponse | null>(() => readStoredSession(localStorage))
  const [authError, setAuthError] = useState("")
  function logout(message?: unknown) {
    clearStoredSession(localStorage)
    setSession(null)
    setAuthError(typeof message === "string" ? message : "")
  }
  function login(response: AuthResponse) {
    saveStoredSession(localStorage, response)
    setSession(response)
    setAuthError("")
  }
  return session
    ? <AuthenticatedApp key={session.accessToken} authToken={session.accessToken} currentUser={session.user} onLogout={logout}/>
    : <LoginPage authError={authError} onLogin={login} setAuthError={setAuthError}/>
}

function AuthenticatedApp({ authToken, currentUser, onLogout }: { authToken: string; currentUser: AuthUser; onLogout: (message?: unknown) => void }) {
  const [requestSession] = useState(() => new AuthSession(authToken, () => onLogout(sessionExpiredMessage)))
  const [analyticsSummary, setAnalyticsSummary] =
    useState<AnalyticsSummary | null>(null)
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true)
  const [analyticsError, setAnalyticsError] = useState<string | null>(null)
  const [partRequests, setPartRequests] = useState<PartRequest[]>([])
  const [missingItemRequests, setMissingItemRequests] = useState<
    MissingItemRequest[]
  >([])
  const [isLoadingRequests, setIsLoadingRequests] = useState(true)
  const [requestsError, setRequestsError] = useState<string | null>(null)
  const {
    parts,
    isLoadingParts,
    partsError,
    setPartsError,
    collaborators,
    isLoadingCollaborators,
    collaboratorsError,
    setCollaboratorsError,
    reservations,
    isLoadingReservations,
    reservationsError,
    setReservationsError,
    loadParts,
    loadCollaborators,
    loadReservations,
  } = useStockData(requestSession)
  const {
    users,
    usersError,
    setUsersError,
    appSettings,
    settingsError,
    settingsSuccess,
    setSettingsError,
    setSettingsSuccess,
    loadUsers,
    loadSettings,
  } = useSettingsData(requestSession, currentUser.role)
  const {
    purchases,
    isLoadingPurchases,
    purchasesError,
    setPurchasesError,
    suppliers,
    isLoadingSuppliers,
    suppliersError,
    setSuppliersError,
    loadPurchases,
    loadSuppliers: reloadSuppliers,
  } = useProcurementData(requestSession, currentUser.role)
  const {
    notificationSummary,
    loadNotificationSummary,
    markAllNotificationsSeen,
    markNotificationSeen,
    deleteNotification,
    clearReadNotifications,
  } = useNotificationSummary(requestSession)
  const {
    activePage, setActivePage, highlightTarget, isNotificationOpen, isSidebarCollapsed,
    setIsSidebarCollapsed, handleNotificationNavigate, toggleNotifications,
  } = useAppNavigation(markNotificationSeen)

  function handleLogout() {
    requestSession.dispose()
    onLogout()
  }

  useEffect(() => {
    requestSession.activate()
    const release = configureApiClient(requestSession)
    return () => { release(); requestSession.dispose() }
  }, [requestSession])

  const apiFetch = requestSession.fetch

  async function loadAnalytics() {
    const isCurrent = requestSession.checkpoint()
    try {
      setIsLoadingAnalytics(true)
      setAnalyticsError(null)

      const response = await apiFetch(ANALYTICS_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load analytics")
      }

      const data = (await response.json()) as AnalyticsSummary
      setAnalyticsSummary(data)
    } catch {
      if (!isCurrent()) return
      setAnalyticsError("Failed to load analytics")
    } finally {
      if (isCurrent()) setIsLoadingAnalytics(false)
    }
  }

  async function loadRequests() {
    const isCurrent = requestSession.checkpoint()
    if (!isCurrent()) return
    try {
      setIsLoadingRequests(true)
      setRequestsError(null)

      const mine = currentUser?.role === "Collaborator"
      const [requests, missingRequests] = await Promise.all([
        requestApi.list(mine),
        requestApi.listMissing(mine),
      ])

      setPartRequests(requests)
      setMissingItemRequests(missingRequests)
    } catch {
      if (!isCurrent()) return
      setRequestsError("Failed to load requests")
    } finally {
      if (isCurrent()) setIsLoadingRequests(false)
    }
  }

  const loadSessionData = useEffectEvent(() => {
    if (!authToken || !currentUser) {
      return
    }

    loadParts()
    loadSettings()
    loadNotificationSummary()

    if (currentUser.role !== "Viewer") {
      loadRequests()
    }

    if (currentUser.role !== "Collaborator") {
      loadCollaborators()
      loadReservations()
      loadAnalytics()
      loadPurchases()
    }

    if (currentUser.role === "Admin") {
      loadUsers()
    }
  })
  useEffect(() => {
    let mounted = true
    // Dispatch only after the session transport has been configured.
    queueMicrotask(() => { if (mounted) loadSessionData() })
    return () => { mounted = false }
  }, [authToken])

  const pages = getVisiblePages(currentUser)
  const canManageParts = hasRole(currentUser, ["Admin", "Inventory Manager"])
  const canBuyParts = hasRole(currentUser, ["Admin", "Inventory Manager"])
  const canManageCollaborators = hasRole(currentUser, ["Admin"])
  const canCreateReservations = hasRole(currentUser, [
    "Admin",
    "Inventory Manager",
  ])
  const canManageReservations = hasRole(currentUser, [
    "Admin",
    "Inventory Manager",
  ])
  const canApproveRequests = hasRole(currentUser, ["Admin", "Inventory Manager"])
  const canRequestParts = hasRole(currentUser, ["Collaborator"])
  const canUsePurchases = hasRole(currentUser, ["Admin", "Inventory Manager"])
  const activeVisiblePage =
    activePage === "Dashboard" || pages.includes(activePage) ? activePage : pages[0]
  useEffect(() => {
    if (activeVisiblePage === "Purchase" || activeVisiblePage === "Suppliers") {
      void reloadSuppliers()
    }
  }, [activeVisiblePage, reloadSuppliers])

  const notificationCount = notificationSummary.totalUnread

  return (
    <AppLayout
      header={
        <Header
          currentUser={currentUser}
          notificationCount={notificationCount}
          onToggleNotifications={toggleNotifications}
          onLogout={handleLogout}
          onNavigateHome={() => setActivePage("Dashboard")}
          notifications={
            isNotificationOpen ? (
              <NotificationDropdown
                summary={notificationSummary}
                onNavigate={handleNotificationNavigate}
                onMarkAllSeen={markAllNotificationsSeen}
                onDelete={deleteNotification}
                onClearRead={clearReadNotifications}
              />
            ) : null
          }
        />
      }
      sidebar={
        <Sidebar
          collapsed={isSidebarCollapsed}
          onToggle={() =>
            setIsSidebarCollapsed((collapsed) => !collapsed)
          }
        >
          <SidebarNavigation
            pages={pages}
            activePage={activeVisiblePage}
            onNavigate={setActivePage}
            badgeCounts={getSidebarBadgeCounts(notificationSummary)}
            collapsed={isSidebarCollapsed}
          />
        </Sidebar>
      }
    >
      <Suspense fallback={<p className="p-6 text-gray-500" role="status">Loading page…</p>}>
        <PageLoadBoundary key={officePages.includes(activeVisiblePage) ? "Office Management" : activeVisiblePage}>
          {officePages.includes(activeVisiblePage) && (
            <OfficeManagementPage key={currentUser.id} page={activeVisiblePage} currentUser={currentUser} apiFetch={apiFetch} onNavigate={setActivePage} />
          )}
          {activeVisiblePage === "Dashboard" && (
            <Dashboard
              parts={parts}
              reservations={reservations}
              collaborators={collaborators}
              currentUser={currentUser}
              users={users}
              partRequests={partRequests}
              purchases={purchases}
              notificationSummary={notificationSummary}
              analyticsSummary={analyticsSummary}
              isLoadingAnalytics={isLoadingAnalytics}
              analyticsError={analyticsError}
              lowStockThreshold={appSettings.lowStockThreshold}
            />
          )}
          {activeVisiblePage === "Inventory" && (
            <InventoryPage
              parts={parts}
              isLoadingParts={isLoadingParts}
              partsError={partsError}
              reloadParts={loadParts}
              reloadAnalytics={loadAnalytics}
              reloadPurchases={loadPurchases}
              setPartsError={setPartsError}
              canManageParts={canManageParts}
              currentUser={currentUser}
              canBuyParts={canBuyParts}
              canRequestParts={canRequestParts}
              reloadRequests={loadRequests}
              reloadNotificationSummary={loadNotificationSummary}
              lowStockThreshold={appSettings.lowStockThreshold}
              stockLocations={appSettings.stockLocations}
              inventoryCategories={appSettings.inventoryCategories}
            />
          )}
          {activeVisiblePage === "Reservations" && (
            <ReservationsPage
              parts={parts}
              collaborators={collaborators}
              partRequests={partRequests}
              isLoadingReservations={isLoadingReservations}
              reservationsError={reservationsError}
              reloadParts={loadParts}
              reloadReservations={loadReservations}
              reloadRequests={loadRequests}
              reloadAnalytics={loadAnalytics}
              reloadNotificationSummary={loadNotificationSummary}
              setReservationsError={setReservationsError}
              canCreateReservations={canCreateReservations}
              canManageReservations={canManageReservations}
            />
          )}
          {activeVisiblePage === "Collaborators" && (
            <Collaborators
              onNavigate={setActivePage}
              apiFetch={apiFetch}
              collaborators={collaborators}
              isLoadingCollaborators={isLoadingCollaborators}
              collaboratorsError={collaboratorsError}
              partRequests={partRequests}
              users={users}
              reloadCollaborators={loadCollaborators}
              reloadAnalytics={loadAnalytics}
              setCollaboratorsError={setCollaboratorsError}
              canManageCollaborators={canManageCollaborators}
              currentUser={currentUser}
            />
          )}
          {activeVisiblePage === "Suppliers" && (
            <SuppliersPage
              suppliers={suppliers}
              isLoadingSuppliers={isLoadingSuppliers}
              suppliersError={suppliersError}
              apiFetch={apiFetch}
              reloadSuppliers={reloadSuppliers}
              setSuppliersError={setSuppliersError}
              canEditSuppliers={
                currentUser.role === "Admin" ||
                currentUser.role === "Inventory Manager"
              }
              canDeleteSuppliers={currentUser.role === "Admin"}
            />
          )}
          {activeVisiblePage === "Analytics" && (
            <Analytics
              analyticsSummary={analyticsSummary}
              isLoadingAnalytics={isLoadingAnalytics}
              analyticsError={analyticsError}
              currentUser={currentUser}
              parts={parts}
              partRequests={partRequests}
              missingItemRequests={missingItemRequests}
              purchases={purchases}
              collaborators={collaborators}
              users={users}
              lowStockThreshold={appSettings.lowStockThreshold}
            />
          )}
          {activeVisiblePage === "Requests" && (
            <RequestsPage
              partRequests={partRequests}
              missingItemRequests={missingItemRequests}
              isLoadingRequests={isLoadingRequests}
              requestsError={requestsError}
              reloadParts={loadParts}
              reloadPurchases={loadPurchases}
              reloadRequests={loadRequests}
              reloadAnalytics={loadAnalytics}
              setRequestsError={setRequestsError}
              canApproveRequests={canApproveRequests}
              highlightTarget={highlightTarget}
              reloadNotificationSummary={loadNotificationSummary}
            />
          )}
          {activeVisiblePage === "Purchase" && canUsePurchases && (
            <PurchasesPage
              purchases={purchases}
              suppliers={suppliers}
              users={users}
              isLoadingPurchases={isLoadingPurchases}
              purchasesError={purchasesError}
              currentUser={currentUser}
              apiFetch={apiFetch}
              reloadPurchases={loadPurchases}
              reloadParts={loadParts}
              reloadAnalytics={loadAnalytics}
              setPurchasesError={setPurchasesError}
              highlightTarget={highlightTarget}
              reloadNotificationSummary={loadNotificationSummary}
            />
          )}
          {(activeVisiblePage === "My Requests" ||
            activeVisiblePage === "Notifications") && (
              <MyRequestsPage
                partRequests={partRequests}
                missingItemRequests={missingItemRequests}
                isLoadingRequests={isLoadingRequests}
                requestsError={requestsError}
                reloadRequests={loadRequests}
                setRequestsError={setRequestsError}
                highlightTarget={highlightTarget}
                reloadNotificationSummary={loadNotificationSummary}
                inventoryCategories={appSettings.inventoryCategories}
              />
            )}
          {activeVisiblePage === "Settings" && (
            <SettingsPage
              users={users}
              usersError={usersError}
              apiFetch={apiFetch}
              reloadUsers={loadUsers}
              setUsersError={setUsersError}
              appSettings={appSettings}
              settingsError={settingsError}
              settingsSuccess={settingsSuccess}
              apiReloadSettings={loadSettings}
              setSettingsError={setSettingsError}
              setSettingsSuccess={setSettingsSuccess}
              highlightTarget={highlightTarget}
              reloadNotificationSummary={loadNotificationSummary}
            />
          )}
        </PageLoadBoundary>
      </Suspense>
    </AppLayout>
  )
}

export default App
