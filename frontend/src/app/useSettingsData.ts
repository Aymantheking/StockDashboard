import { defaultSettings } from "../features/settings/settingsDefaults"
import type { AuthSession } from "../features/auth/authSession"
import { useRef, useState } from "react"
import { endpoints } from "../shared/api/endpoints"
import type { AppSettings } from "../features/settings/settingsTypes"
import type { AuthUser } from "../features/auth/authTypes"

const USERS_API_URL = endpoints.users
const SETTINGS_API_URL = endpoints.settings

export function useSettingsData(requestSession: AuthSession, role: AuthUser["role"]) {
  const [users, setUsers] = useState<AuthUser[]>([])
  const [usersError, setUsersError] = useState<string | null>(null)
  const [appSettings, setAppSettings] = useState<AppSettings>(defaultSettings)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSuccess, setSettingsSuccess] = useState("")
  const latestSettingsLoad = useRef(0)
  const apiFetch = requestSession.fetch

  async function loadUsers() {
    const isCurrent = requestSession.checkpoint()
    if (role !== "Admin") {
      return
    }

    try {
      setUsersError(null)
      const response = await apiFetch(USERS_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load users")
      }

      setUsers((await response.json()) as AuthUser[])
    } catch {
      if (!isCurrent()) return
      setUsersError("Failed to load users")
    }
  }

  async function loadSettings() {
    const isCurrent = requestSession.checkpoint()
    const load = ++latestSettingsLoad.current
    try {
      setSettingsError(null)
      const response = await apiFetch(SETTINGS_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load settings")
      }

      const data = (await response.json()) as Partial<AppSettings>
      if (!isCurrent() || load !== latestSettingsLoad.current) return
      setAppSettings((current) => ({
        ...current,
        ...data,
        appName: "Scalian Inventory System",
        stockLocations: data.stockLocations?.length
          ? data.stockLocations
          : current.stockLocations,
        inventoryCategories: data.inventoryCategories?.length
          ? data.inventoryCategories
          : current.inventoryCategories,
      }))
    } catch {
      if (!isCurrent() || load !== latestSettingsLoad.current) return
      setSettingsError("Failed to load settings")
    }
  }

  return {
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
  }
}
