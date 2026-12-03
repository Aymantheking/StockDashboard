import { useState } from "react"
import type { ApiFetch } from "../../shared/api/apiClient"
import { endpoints } from "../../shared/api/endpoints"
import type { AppSettings } from "./settingsTypes"

const SETTINGS_API_URL = endpoints.settings

export function useSettingsDraft({
  appSettings,
  apiFetch,
  apiReloadSettings,
  setSettingsError,
  setSettingsSuccess,
}: {
  appSettings: AppSettings
  apiFetch: ApiFetch
  apiReloadSettings: () => Promise<void>
  setSettingsError: (error: string | null) => void
  setSettingsSuccess: (message: string) => void
}) {
  const [lowStockThreshold, setLowStockThreshold] = useState(
    appSettings.lowStockThreshold
  )
  const [lateReturnPenaltyStars, setLateReturnPenaltyStars] = useState(
    appSettings.lateReturnPenaltyStars
  )
  const [damagedItemPenaltyStars, setDamagedItemPenaltyStars] = useState(
    appSettings.damagedItemPenaltyStars
  )
  const [stockLocations, setStockLocations] = useState(
    appSettings.stockLocations
  )
  const [inventoryCategories, setInventoryCategories] = useState(
    appSettings.inventoryCategories
  )

  const [settingsSource, setSettingsSource] = useState(appSettings)
  if (settingsSource !== appSettings) {
    setSettingsSource(appSettings)
    setLowStockThreshold(appSettings.lowStockThreshold)
    setLateReturnPenaltyStars(appSettings.lateReturnPenaltyStars)
    setDamagedItemPenaltyStars(appSettings.damagedItemPenaltyStars)
    setStockLocations(appSettings.stockLocations)
    setInventoryCategories(appSettings.inventoryCategories)
  }

  async function handleSaveLowStockThreshold() {
    try {
      setSettingsError(null)
      setSettingsSuccess("")
      const response = await apiFetch(`${SETTINGS_API_URL}/low-stock-threshold`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lowStockThreshold }),
      })

      if (!response.ok) {
        throw new Error("Failed to update threshold")
      }

      await apiReloadSettings()
      setSettingsSuccess("Low stock threshold saved.")
    } catch {
      setSettingsSuccess("")
      setSettingsError("Failed to update low stock threshold")
    }
  }

  async function handleSaveRatingRules() {
    try {
      setSettingsError(null)
      setSettingsSuccess("")
      const response = await apiFetch(`${SETTINGS_API_URL}/rating-rules`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lateReturnPenaltyStars,
          damagedItemPenaltyStars,
        }),
      })

      if (!response.ok) {
        throw new Error("Failed to update rating rules")
      }

      await apiReloadSettings()
      setSettingsSuccess("Rating rules saved.")
    } catch {
      setSettingsSuccess("")
      setSettingsError("Failed to update rating rules")
    }
  }

  async function handleSaveStockLocations() {
    try {
      setSettingsError(null)
      setSettingsSuccess("")
      const response = await apiFetch(`${SETTINGS_API_URL}/stock-locations`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockLocations }),
      })

      if (!response.ok) {
        throw new Error("Failed to update stock locations")
      }

      await apiReloadSettings()
      setSettingsSuccess("Stock locations saved.")
    } catch {
      setSettingsSuccess("")
      setSettingsError("Failed to update stock locations")
    }
  }

  async function handleSaveInventoryCategories() {
    try {
      setSettingsError(null)
      setSettingsSuccess("")
      const response = await apiFetch(`${SETTINGS_API_URL}/inventory-categories`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inventoryCategories }),
      })

      if (!response.ok) {
        throw new Error("Failed to update inventory categories")
      }

      await apiReloadSettings()
      setSettingsSuccess("Inventory categories saved.")
    } catch {
      setSettingsSuccess("")
      setSettingsError("Failed to update inventory categories")
    }
  }

  return {
    lowStockThreshold,
    setLowStockThreshold,
    lateReturnPenaltyStars,
    setLateReturnPenaltyStars,
    damagedItemPenaltyStars,
    setDamagedItemPenaltyStars,
    stockLocations,
    setStockLocations,
    inventoryCategories,
    setInventoryCategories,
    handleSaveLowStockThreshold,
    handleSaveRatingRules,
    handleSaveStockLocations,
    handleSaveInventoryCategories,
  }
}
