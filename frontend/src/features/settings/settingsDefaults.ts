import type { AppSettings } from "./settingsTypes"

export const defaultInventoryCategories: readonly string[] = Object.freeze([
  "Microprocessors",
  "Microcontrollers",
  "PCBs",
  "Sensors",
  "Actuators",
  "Development Boards",
  "Communication Modules",
  "Connectors",
  "Cables",
  "Power Modules",
  "Test Equipment",
  "Tools",
  "Other",
])
const defaultStockLocations = ["Office", "Laboratory", "Room 1", "Cabinet C1", "Cabinet C2", "Receiving Area"]

/** Fresh arrays: configurable state must never mutate the fallback catalog. */
export function defaultSettings(): AppSettings {
  return {
    lowStockThreshold: 5,
    lateReturnPenaltyStars: 0.5,
    damagedItemPenaltyStars: 1,
    stockLocations: [...defaultStockLocations],
    inventoryCategories: [...defaultInventoryCategories],
    appName: "Scalian Inventory System",
  }
}
