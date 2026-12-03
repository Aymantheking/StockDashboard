import { useEffect, useMemo, useRef, useState } from "react"
import { Eye, FilePlus2, MessageSquarePlus, Pencil, ShoppingCart, Trash2 } from "lucide-react"
import { BulkActionBar } from "../../shared/components/BulkActionBar"
import { ConfirmModal } from "../../shared/components/ConfirmModal"
import { FilterPanel } from "../../shared/components/FilterPanel"
import { IconButton } from "../../shared/components/IconButton"
import { Pagination } from "../../shared/components/Pagination"
import { StatusBadge } from "../../shared/components/StatusBadge"
import { SelectionCell, SelectionHeader } from "../../shared/components/TableSelection"
import {
  applyFilterConditions,
  type FilterCondition,
  type FilterField,
  type FilterMatchMode,
} from "../../shared/hooks/useFilters"
import { usePageSelection } from "../../shared/hooks/usePageSelection"
import { getPageItems } from "../../shared/hooks/usePagination"
import { inventoryApi } from "../../services/api/inventoryApi"
import { purchaseApi, type CreatePurchaseInput } from "../../services/api/purchaseApi"
import { requestApi } from "../../services/api/requestApi"
import type { PurchasePriority } from "../purchases/purchasesTypes"
import { MissingItemRequestModal } from "../requests/MissingItemRequestModal"
import type { Part } from "./inventoryTypes"
import type { AuthUser } from "../auth/authTypes"
import type { InventoryDivision } from "../../shared/types/organization"
import {
  sharedDivisionLabel,
  emptyPart,
  getInventoryStatus,
  getApiErrorMessage,
} from "./inventoryWorkflow"
import { PartModal } from "./PartModal"
import { PartDetailsModal } from "./PartDetailsModal"
import { BuyPartModal, BulkBuyPartsModal } from "./BuyPartModal"
import { PartRequestModal } from "./PartRequestModal"

export type InventoryPageProps = {
  parts: Part[]
  isLoadingParts: boolean
  partsError: string | null
  reloadParts: () => Promise<void>
  reloadAnalytics: () => Promise<void>
  reloadPurchases: () => Promise<void>
  setPartsError: React.Dispatch<React.SetStateAction<string | null>>
  canManageParts: boolean
  currentUser: AuthUser
  canBuyParts: boolean
  canRequestParts: boolean
  reloadRequests: () => Promise<void>
  reloadNotificationSummary: () => Promise<void>
  lowStockThreshold: number
  stockLocations: string[]
  inventoryCategories: string[]
}

export function InventoryPage({
  parts,
  isLoadingParts,
  partsError,
  reloadParts,
  reloadAnalytics,
  reloadPurchases,
  setPartsError,
  canManageParts,
  currentUser,
  canBuyParts,
  canRequestParts,
  reloadRequests,
  reloadNotificationSummary,
  lowStockThreshold,
  stockLocations,
  inventoryCategories,
}: InventoryPageProps) {
  const [search, setSearch] = useState("")
  const [divisions, setDivisions] = useState<InventoryDivision[]>([])
  const [divisionsError, setDivisionsError] = useState<string | null>(null)
  const [divisionFilter, setDivisionFilter] = useState("")
  const isAdmin = currentUser.role === "Admin"
  const managedDivision = currentUser.managedDivision || currentUser.division
  const visibleDivisions = useMemo(() => divisions.filter(division => isAdmin || division === managedDivision), [divisions, isAdmin, managedDivision])
  const canEditPart = (part: Part) => isAdmin ||
    (canManageParts && part.assignedDivision !== null && part.assignedDivision === managedDivision)

  useEffect(() => {
    let active = true
    inventoryApi.divisions().then(values => {
      if (active) setDivisions(values)
    }).catch(() => {
      if (active) setDivisionsError("Failed to load division options. Reopen Inventory to retry.")
    })
    return () => { active = false }
  }, [])
  const [advancedFilters, setAdvancedFilters] = useState<FilterCondition[]>([])
  const [advancedMatchMode, setAdvancedMatchMode] =
    useState<FilterMatchMode>("all")
  const [page, setPage] = useState(1)
  const [editingPart, setEditingPart] = useState<Part | null>(null)
  const [deletingPart, setDeletingPart] = useState<Part | null>(null)
  const [requestingPart, setRequestingPart] = useState<Part | null>(null)
  const [missingRequestPart, setMissingRequestPart] = useState<Part | null>(null)
  const [viewingPart, setViewingPart] = useState<Part | null>(null)
  const [buyingPart, setBuyingPart] = useState<Part | null>(null)
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false)
  const [isBulkBuyOpen, setIsBulkBuyOpen] = useState(false)
  const purchaseSaveInFlight = useRef(false)

  const inventoryFilterFields = useMemo<FilterField<Part>[]>(() => [
    { key: "name", label: "Name", type: "text", getValue: (part) => part.name },
    { key: "category", label: "Category", type: "text", getValue: (part) => part.category },
    { key: "assignedDivision", label: "Division", type: "select", options: [sharedDivisionLabel, ...visibleDivisions], getValue: (part) => part.assignedDivision ?? sharedDivisionLabel },
    { key: "manufacturer", label: "Manufacturer", type: "text", getValue: (part) => part.manufacturer },
    { key: "reference", label: "Reference", type: "text", getValue: (part) => part.reference },
    { key: "location", label: "Location", type: "text", getValue: (part) => part.location },
    { key: "totalQuantity", label: "Total quantity", type: "number", getValue: (part) => part.totalQuantity },
    { key: "availableQuantity", label: "Available quantity", type: "number", getValue: (part) => part.availableQuantity },
    { key: "reservedQuantity", label: "Reserved quantity", type: "number", getValue: (part) => part.reservedQuantity },
    { key: "borrowedQuantity", label: "Borrowed quantity", type: "number", getValue: (part) => part.borrowedQuantity },
    { key: "damagedQuantity", label: "Damaged quantity", type: "number", getValue: (part) => part.damagedQuantity },
    { key: "status", label: "Status", type: "text", getValue: (part) => part.status },
  ], [visibleDivisions])
  const filteredParts = useMemo(() => {
    const query = search.trim().toLowerCase()
    const divisionParts = parts.filter(part => !divisionFilter ||
      (divisionFilter === "shared" ? part.assignedDivision === null : part.assignedDivision === divisionFilter))
    const searchedParts = divisionParts.filter(
      (part) =>
        !query ||
        [part.name, part.category, part.manufacturer, part.reference, part.location]
          .join(" ")
          .toLowerCase()
          .includes(query)
    )
    return applyFilterConditions(
      searchedParts,
      inventoryFilterFields,
      advancedFilters,
      advancedMatchMode
    ).sort((first, second) =>
      first.name.localeCompare(second.name, undefined, { sensitivity: "base" })
    )
  }, [parts, search, divisionFilter, advancedFilters, advancedMatchMode, inventoryFilterFields])
  const paginatedParts = getPageItems(filteredParts, page)
  const partSelection = usePageSelection(paginatedParts.items, page)
  const selectedParts = paginatedParts.items.filter((part) =>
    partSelection.selectedIds.has(part.id)
  )

  async function savePart(part: Part) {
    const { id, ...input } = part
    try {
      setPartsError(null)
      if (id) {
        await inventoryApi.update(id, input)
      } else {
        await inventoryApi.create(input)
      }
      await Promise.all([reloadParts(), reloadAnalytics()])
      setEditingPart(null)
      return null
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        id ? "Failed to update part" : "Failed to create part"
      )
      if (
        message.toLowerCase().includes("payload") ||
        message.includes("413")
      ) {
        return "Image is too large. Please upload a smaller image."
      }
      return message
    }
  }

  async function deletePart() {
    if (!deletingPart) {
      return
    }
    try {
      setPartsError(null)
      await inventoryApi.remove(deletingPart.id)
      await Promise.all([reloadParts(), reloadAnalytics()])
      setDeletingPart(null)
    } catch {
      setPartsError("Failed to delete part")
    }
  }

  async function deleteSelectedParts() {
    try {
      setPartsError(null)
      await Promise.all(
        selectedParts.filter(canEditPart).map((part) => inventoryApi.remove(part.id))
      )
      await Promise.all([reloadParts(), reloadAnalytics()])
      partSelection.clear()
      setIsBulkDeleteOpen(false)
    } catch {
      setPartsError("Failed to delete selected parts")
    }
  }

  async function createPurchase(input: CreatePurchaseInput) {
    if (purchaseSaveInFlight.current) {
      return
    }

    purchaseSaveInFlight.current = true
    try {
      setPartsError(null)
      await purchaseApi.create(input)
      await Promise.all([
        reloadParts(),
        reloadPurchases(),
        reloadNotificationSummary(),
      ])
      setBuyingPart(null)
    } catch {
      setPartsError("Failed to create purchase request")
    } finally {
      purchaseSaveInFlight.current = false
    }
  }

  async function createBulkPurchases(input: {
    quantity: number
    reason: string
    priority: PurchasePriority
  }) {
    if (purchaseSaveInFlight.current) {
      return
    }

    purchaseSaveInFlight.current = true
    try {
      setPartsError(null)
      await Promise.all(
        selectedParts.map((part) =>
          purchaseApi.create({
            sourcePartId: part.id,
            itemName: part.name,
            category: part.category,
            manufacturer: part.manufacturer,
            reference: part.reference,
            ...input,
          })
        )
      )
      await Promise.all([
        reloadParts(),
        reloadPurchases(),
        reloadNotificationSummary(),
      ])
      partSelection.clear()
      setIsBulkBuyOpen(false)
    } catch {
      setPartsError("Failed to create purchase requests")
    } finally {
      purchaseSaveInFlight.current = false
    }
  }

  async function requestPart(input: {
    quantity: number
    requestType: "Reservation" | "Borrow"
    reason: string
    startDate: string
    dueDate: string
  }) {
    if (!requestingPart) {
      return
    }
    try {
      setPartsError(null)
      await requestApi.create({
        partId: requestingPart.id,
        quantity: input.quantity,
        requestType: input.requestType,
        reason: input.reason,
        expectedReturnDate: input.dueDate,
        usageDate: input.requestType === "Reservation" ? input.startDate : undefined,
        startDate: input.requestType === "Borrow" ? input.startDate : undefined,
        dueDate: input.requestType === "Borrow" ? input.dueDate : undefined,
      })
      await Promise.all([reloadRequests(), reloadNotificationSummary()])
      return null
    } catch (error) {
      return getApiErrorMessage(error, "Failed to submit part request")
    }
  }

  async function createMissingItemRequest(input: {
    partId?: number | null
    itemName: string
    category: string
    manufacturer: string
    reference: string
    quantityNeeded: number
    reason: string
    neededDate: string
  }) {
    try {
      setPartsError(null)
      await requestApi.createMissing(input)
      await Promise.all([reloadRequests(), reloadNotificationSummary()])
      return null
    } catch (error) {
      return getApiErrorMessage(error, "Failed to submit missing item request")
    }
  }

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-3xl font-bold">Inventory</h2>
          <p className="mt-1 text-sm text-gray-500">
            {parts.length} parts tracked, low stock threshold {lowStockThreshold}
          </p>
        </div>
        {canManageParts && (
          <button
            onClick={() => setEditingPart(emptyPart)}
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black"
          >
            + Add Part
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg bg-white p-6 shadow">
        {isLoadingParts && (
          <div className="mb-6 rounded border border-gray-200 bg-gray-50 px-4 py-3 text-gray-600">
            Loading inventory...
          </div>
        )}
        {partsError && (
          <div className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            {partsError}
          </div>
        )}
        {divisionsError && <p role="alert" className="mb-4 text-sm text-red-700">{divisionsError}</p>}
        <div className="mb-6 flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <input
            type="search"
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1) }}
            placeholder="Search name, reference, category, manufacturer..."
            className="min-w-0 flex-1 rounded border border-gray-300 px-4 py-2 sm:w-[420px] sm:flex-none"
          />
          <select
            aria-label="Filter inventory by division"
            value={divisionFilter}
            onChange={(event) => { setDivisionFilter(event.target.value); setPage(1) }}
            className="max-w-full rounded border border-gray-300 px-4 py-2 text-sm"
          >
            <option value="">All accessible divisions</option>
            <option value="shared">{sharedDivisionLabel}</option>
            {visibleDivisions.map(division => <option key={division}>{division}</option>)}
          </select>
          <FilterPanel
            fields={inventoryFilterFields}
            conditions={advancedFilters}
            matchMode={advancedMatchMode}
            onApply={(conditions, mode) => {
              setAdvancedFilters(conditions)
              setAdvancedMatchMode(mode)
              setPage(1)
            }}
          />
        </div>

        <BulkActionBar count={partSelection.selectedCount}>
          {canBuyParts && (
            <button
              onClick={() => setIsBulkBuyOpen(true)}
              className="rounded bg-yellow-400 px-3 py-2 text-sm font-semibold text-black"
            >
              Buy selected
            </button>
          )}
          {canManageParts && (
            <button
              onClick={() => setIsBulkDeleteOpen(true)}
              disabled={selectedParts.length === 0 || selectedParts.some(part => !canEditPart(part))}
              title="Managers can delete only inventory owned by their division"
              className="rounded bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Delete selected
            </button>
          )}
        </BulkActionBar>

        <table className="w-full min-w-[1300px]">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <SelectionHeader
                checked={partSelection.allSelected}
                onChange={partSelection.toggleAll}
              />
              <th className="px-3 py-3 text-left">Part</th>
              <th className="px-3 py-3 text-left">Category</th>
              <th className="px-3 py-3 text-left">Division</th>
              <th className="px-3 py-3 text-left">Reference</th>
              <th className="px-3 py-3 text-left">Manufacturer</th>
              <th className="px-3 py-3 text-center">Total</th>
              <th className="px-3 py-3 text-center">Available</th>
              <th className="px-3 py-3 text-center">Reserved</th>
              <th className="px-3 py-3 text-center">Borrowed</th>
              <th className="px-3 py-3 text-center">Damaged</th>
              <th className="px-3 py-3 text-left">Location</th>
              <th className="px-3 py-3 text-left">Status</th>
              <th className="px-3 py-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginatedParts.items.map((part) => {
              const status = getInventoryStatus(part, lowStockThreshold)
              const lowStock = status === "Low Stock"
              return (
                <tr
                  key={part.id}
                  className={`border-b border-gray-100 hover:bg-gray-50 ${
                    partSelection.selectedIds.has(part.id) ? "bg-yellow-50" : ""
                  }`}
                >
                  <SelectionCell
                    checked={partSelection.selectedIds.has(part.id)}
                    onChange={() => partSelection.toggle(part.id)}
                    label={`Select ${part.name}`}
                  />
                  <td className="px-3 py-3 font-semibold">{part.name}</td>
                  <td className="px-3 py-3">{part.category || "N/A"}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${part.assignedDivision === null ? "bg-teal-100 text-teal-800" : "bg-[var(--hover)] text-[var(--primary)]"}`}>
                      {part.assignedDivision ?? sharedDivisionLabel}
                    </span>
                  </td>
                  <td className="px-3 py-3">{part.reference || "N/A"}</td>
                  <td className="px-3 py-3">{part.manufacturer || "N/A"}</td>
                  <td className="px-3 py-3 text-center">{part.totalQuantity}</td>
                  <td className={`px-3 py-3 text-center font-semibold ${lowStock ? "text-orange-600" : ""}`}>
                    {part.availableQuantity}
                  </td>
                  <td className="px-3 py-3 text-center">{part.reservedQuantity}</td>
                  <td className="px-3 py-3 text-center">{part.borrowedQuantity}</td>
                  <td className="px-3 py-3 text-center">{part.damagedQuantity}</td>
                  <td className="px-3 py-3">{part.location || "N/A"}</td>
                  <td className="px-3 py-3">
                    <StatusBadge status={status} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex gap-2">
                      {canRequestParts && (
                        part.availableQuantity > 0 ? (
                          <IconButton
                            icon={<FilePlus2 className="h-4 w-4" />}
                            label="Request this part"
                            onClick={() => setRequestingPart(part)}
                            tone="yellow"
                          />
                        ) : (
                          <IconButton
                            icon={<MessageSquarePlus className="h-4 w-4" />}
                            label="Ask manager"
                            onClick={() => setMissingRequestPart(part)}
                            tone="yellow"
                          />
                        )
                      )}
                      {canBuyParts && (
                        <IconButton
                          icon={<ShoppingCart className="h-4 w-4" />}
                          label={`Purchase ${part.name}`}
                          onClick={() => setBuyingPart(part)}
                          tone="yellow"
                        />
                      )}
                      {canEditPart(part) && (
                        <>
                          <IconButton
                            icon={<Pencil className="h-4 w-4" />}
                            label="Edit part"
                            onClick={() => setEditingPart(part)}
                            tone="blue"
                          />
                          <IconButton
                            icon={<Trash2 className="h-4 w-4" />}
                            label="Delete part"
                            onClick={() => setDeletingPart(part)}
                            tone="red"
                          />
                        </>
                      )}
                      <IconButton
                        icon={<Eye className="h-4 w-4" />}
                        label="View part details"
                        onClick={() => setViewingPart(part)}
                        tone="neutral"
                      />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pagination
          page={paginatedParts.page}
          totalPages={paginatedParts.totalPages}
          start={paginatedParts.start}
          end={paginatedParts.end}
          total={paginatedParts.total}
          onPageChange={setPage}
        />
      </div>

      {editingPart && (
        <PartModal
          part={editingPart}
          stockLocations={stockLocations}
          inventoryCategories={inventoryCategories}
          divisions={visibleDivisions}
          canManageShared={isAdmin}
          onClose={() => setEditingPart(null)}
          onSave={savePart}
        />
      )}
      {viewingPart && (
        <PartDetailsModal
          part={viewingPart}
          status={getInventoryStatus(viewingPart, lowStockThreshold)}
          onClose={() => setViewingPart(null)}
        />
      )}
      {requestingPart && (
        <PartRequestModal
          part={requestingPart}
          onClose={() => setRequestingPart(null)}
          onSave={requestPart}
        />
      )}
      {missingRequestPart && (
        <MissingItemRequestModal
          initialValues={{
            partId: missingRequestPart.id,
            itemName: missingRequestPart.name,
            category: missingRequestPart.category,
            manufacturer: missingRequestPart.manufacturer,
            reference: missingRequestPart.reference,
            quantityNeeded: 1,
          }}
          lockIdentityFields
          inventoryCategories={inventoryCategories}
          onClose={() => setMissingRequestPart(null)}
          onSave={createMissingItemRequest}
        />
      )}
      {buyingPart && (
        <BuyPartModal
          part={buyingPart}
          onClose={() => setBuyingPart(null)}
          onSave={createPurchase}
        />
      )}
      {deletingPart && (
        <ConfirmModal
          title="Delete Part"
          message={`Delete ${deletingPart.name}? This action cannot be undone.`}
          confirmLabel="Delete"
          onClose={() => setDeletingPart(null)}
          onConfirm={deletePart}
        />
      )}
      {isBulkDeleteOpen && (
        <ConfirmModal
          title="Delete Parts"
          message={`Delete ${partSelection.selectedCount} selected parts? This action cannot be undone.`}
          confirmLabel="Delete selected"
          onClose={() => setIsBulkDeleteOpen(false)}
          onConfirm={deleteSelectedParts}
        />
      )}
      {isBulkBuyOpen && (
        <BulkBuyPartsModal
          parts={selectedParts}
          onClose={() => setIsBulkBuyOpen(false)}
          onSave={createBulkPurchases}
        />
      )}
    </>
  )
}
