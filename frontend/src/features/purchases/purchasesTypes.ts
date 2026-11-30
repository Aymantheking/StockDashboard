import type { Division } from "../../shared/types/organization"

export type PurchasePriority = "Low" | "Medium" | "High" | "Critical"

export type PurchaseStatus =
  | "Pending"
  | "Approved"
  | "Ordered"
  | "In Transit"
  | "Received"
  | "Cancelled"

export type PurchaseDivision = Division

export type Purchase = {
  id: number
  sourcePartId: number | null
  sourceMissingItemRequestId: number | null
  itemName: string
  category: string
  manufacturer: string
  reference: string
  quantity: number
  reason: string
  priority: PurchasePriority
  status: PurchaseStatus
  requestedById: number
  division: PurchaseDivision
  supplierName: string
  supplierContact: string
  unitPrice: number
  totalPrice: number
  expectedArrivalDate: string | null
  receivedDate: string | null
  adminComment: string
  createdAt?: string
  updatedAt?: string
}
