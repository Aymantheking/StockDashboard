import type { AuthSession } from "../features/auth/authSession"
import { useCallback, useRef, useState } from "react"
import { endpoints } from "../shared/api/endpoints"
import type { Purchase } from "../features/purchases/purchasesTypes"
import type { Supplier } from "../features/suppliers/suppliersTypes"
import type { AuthUser } from "../features/auth/authTypes"

const PURCHASES_API_URL = endpoints.purchases
const SUPPLIERS_API_URL = endpoints.suppliers

export function useProcurementData(requestSession: AuthSession, role: AuthUser["role"]) {
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [isLoadingPurchases, setIsLoadingPurchases] = useState(false)
  const [purchasesError, setPurchasesError] = useState<string | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [isLoadingSuppliers, setIsLoadingSuppliers] = useState(false)
  const [suppliersError, setSuppliersError] = useState<string | null>(null)
  const latestSupplierLoad = useRef(0)
  const apiFetch = requestSession.fetch

  async function loadPurchases() {
    const isCurrent = requestSession.checkpoint()
    if (
      role !== "Admin" &&
      role !== "Inventory Manager"
    ) {
      return
    }

    try {
      setIsLoadingPurchases(true)
      setPurchasesError(null)
      const response = await apiFetch(PURCHASES_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load purchases")
      }

      setPurchases((await response.json()) as Purchase[])
    } catch {
      if (!isCurrent()) return
      setPurchasesError("Failed to load purchases")
    } finally {
      if (isCurrent()) setIsLoadingPurchases(false)
    }
  }

  const loadSuppliers = useCallback(async () => {
    const isCurrentSession = requestSession.checkpoint()
    if (
      !isCurrentSession() ||
      (role !== "Admin" && role !== "Inventory Manager")
    ) {
      return
    }
    const load = ++latestSupplierLoad.current
    const isCurrent = () => isCurrentSession() && load === latestSupplierLoad.current

    try {
      setIsLoadingSuppliers(true)
      setSuppliersError(null)
      const response = await apiFetch(SUPPLIERS_API_URL)

      if (!response.ok) {
        throw new Error("Failed to load suppliers")
      }

      const data = (await response.json()) as Supplier[]
      if (isCurrent()) setSuppliers(data)
    } catch {
      if (!isCurrent()) return
      setSuppliersError("Failed to load suppliers")
    } finally {
      if (isCurrent()) setIsLoadingSuppliers(false)
    }
  }, [apiFetch, requestSession, role])

  return {
    purchases,
    isLoadingPurchases,
    purchasesError,
    setPurchasesError,
    suppliers,
    isLoadingSuppliers,
    suppliersError,
    setSuppliersError,
    loadPurchases,
    loadSuppliers,
  }
}
