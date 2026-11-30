import { WorkflowStatusBadge } from "../../shared/components/WorkflowStatusBadge"
import { divisions, collaboratorGroups } from "../../shared/types/organization"
import { useEffect, useState } from "react"
import { Eye, FileText, RotateCcw } from "lucide-react"
import { BulkActionBar as BulkToolbar } from "../../shared/components/BulkActionBar"
import { ConfirmModal as BulkConfirmModal } from "../../shared/components/ConfirmModal"
import { FilterPanel } from "../../shared/components/FilterPanel"
import { IconButton } from "../../shared/components/IconButton"
import { Pagination } from "../../shared/components/Pagination"
import { TableTextCell as TextCell } from "../../shared/components/TableTextCell"
import { SelectionCell, SelectionHeader } from "../../shared/components/TableSelection"
import {
  applyFilterConditions,
  type FilterCondition,
  type FilterField,
  type FilterMatchMode,
} from "../../shared/hooks/useFilters"
import { usePageSelection } from "../../shared/hooks/usePageSelection"
import { getPageItems } from "../../shared/hooks/usePagination"
import { getTodayDate, formatRequestedAt } from "../../shared/utils/formatDate"
import type { Collaborator } from "../collaborators/collaboratorsTypes"
import type { Part } from "../inventory/inventoryTypes"
import type { Reservation } from "./reservationsTypes"
import type { PartRequest } from "../requests/requestsTypes"
import { requestApi } from "../../services/api/requestApi"
import { ReservationModal } from "./ReservationModal"
import {
  getRequestStartDate,
  getRequestDueDate,
  hasReturnReport,
} from "../requests/requestWorkflow"
import { ActionCommentModal } from "../requests/ActionCommentModal"
import { RequestDetailsModal } from "../requests/RequestDetailsModal"
import { ReturnReportModal } from "../requests/ReturnReportModal"

export function ReservationsPage({
  parts,
  collaborators,
  partRequests,
  isLoadingReservations,
  reservationsError,
  reloadParts,
  reloadReservations,
  reloadRequests,
  reloadAnalytics,
  reloadNotificationSummary,
  setReservationsError,
  canCreateReservations,
  canManageReservations,
}: {
  parts: Part[]
  collaborators: Collaborator[]
  partRequests: PartRequest[]
  isLoadingReservations: boolean
  reservationsError: string | null
  reloadParts: () => Promise<void>
  reloadReservations: () => Promise<void>
  reloadRequests: () => Promise<void>
  reloadAnalytics: () => Promise<void>
  reloadNotificationSummary: () => Promise<void>
  setReservationsError: React.Dispatch<React.SetStateAction<string | null>>
  canCreateReservations: boolean
  canManageReservations: boolean
}) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [pendingReturnRequestId, setPendingReturnRequestId] = useState<number | null>(
    null
  )
  const [viewingReturnReport, setViewingReturnReport] =
    useState<PartRequest | null>(null)
  const [viewingRequestDetails, setViewingRequestDetails] =
    useState<PartRequest | null>(null)
  const [isBulkReturnOpen, setIsBulkReturnOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [dateSort, setDateSort] = useState<"latest" | "oldest">("latest")
  const [advancedFilters, setAdvancedFilters] = useState<FilterCondition[]>([])
  const [advancedMatchMode, setAdvancedMatchMode] =
    useState<FilterMatchMode>("all")
  const operationalRequests = partRequests.filter(
    (request) =>
      request.status === "Reserved" ||
      request.status === "Borrowed" ||
      request.status === "Return Pending" ||
      request.status === "Returned" ||
      request.status === "Damaged"
  )
  const reservationFilterFields: FilterField<PartRequest>[] = [
    { key: "collaborator", label: "Collaborator", type: "text", getValue: (item) => item.collaborator?.name },
    { key: "part", label: "Part", type: "text", getValue: (item) => `${item.part?.name || ""} ${item.part?.reference || ""}` },
    { key: "type", label: "Request Type", type: "select", options: ["Reservation", "Borrow"], getValue: (item) => item.requestType },
    { key: "quantity", label: "Quantity", type: "number", getValue: (item) => item.quantity },
    { key: "start", label: "Start Date", type: "date", getValue: (item) => item.startDate || item.usageDate },
    { key: "due", label: "Due Date", type: "date", getValue: (item) => item.dueDate || item.usageDate },
    { key: "status", label: "Status", type: "select", options: ["Reserved", "Borrowed", "Return Pending", "Returned", "Damaged"], getValue: (item) => item.status },
    { key: "division", label: "Division", type: "select", options: divisions, getValue: (item) => item.collaborator?.division },
    { key: "group", label: "Group", type: "select", options: collaboratorGroups, getValue: (item) => item.collaborator?.group },
  ]
  const filteredRequests = applyFilterConditions(
    operationalRequests.filter((request) => {
      const normalizedSearch = search.trim().toLowerCase()
      const matchesSearch =
        !normalizedSearch ||
        (request.collaborator?.name || "")
          .toLowerCase()
          .includes(normalizedSearch) ||
        (request.part?.name || "").toLowerCase().includes(normalizedSearch) ||
        (request.part?.reference || "").toLowerCase().includes(normalizedSearch)
      return matchesSearch
    }),
    reservationFilterFields,
    advancedFilters,
    advancedMatchMode
  )
    .sort((firstRequest, secondRequest) => {
      const getSortTime = (request: PartRequest) => {
        const date =
          request.createdAt ||
          request.startDate ||
          request.usageDate ||
          request.expectedReturnDate
        return date ? new Date(date).getTime() : request.id
      }
      const difference = getSortTime(firstRequest) - getSortTime(secondRequest)
      return dateSort === "latest" ? -difference : difference
    })
  const paginatedRequests = getPageItems(filteredRequests, page)
  const reservationSelection = usePageSelection(paginatedRequests.items, page)

  useEffect(() => {
    setPage(1)
  }, [search, dateSort, advancedFilters, advancedMatchMode])

  async function handleCreate(reservation: Reservation) {
    const requestType: "Borrow" | "Reservation" =
      reservation.status === "Borrowed" ? "Borrow" : "Reservation"
    const requestPayload =
      requestType === "Borrow"
        ? {
          collaboratorId: reservation.collaboratorId,
          partId: reservation.partId,
          quantity: reservation.quantity,
          requestType,
          reason: "Created directly from Reservations page",
          startDate: getTodayDate(),
          dueDate: reservation.expectedReturnDate,
        }
        : {
          collaboratorId: reservation.collaboratorId,
          partId: reservation.partId,
          quantity: reservation.quantity,
          requestType,
          reason: "Created directly from Reservations page",
          usageDate: reservation.expectedReturnDate,
        }

    try {
      setReservationsError(null)

      const createdRequest = await requestApi.create(requestPayload)
      await requestApi.action(
        createdRequest.id,
        "approve",
        "Created directly from Reservations page"
      )

      await reloadReservations()
      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      setIsModalOpen(false)
    } catch {
      setReservationsError("Failed to create reservation")
    }
  }

  async function returnRequest(id: number, managerComment = "") {
    try {
      setReservationsError(null)

      await requestApi.action(id, "return", managerComment)

      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      setPendingReturnRequestId(null)
    } catch {
      setReservationsError("Failed to return request")
    }
  }

  async function handleBulkReturn(managerComment: string) {
    const eligibleIds = paginatedRequests.items
      .filter(
        (request) =>
          reservationSelection.selectedIds.has(request.id) &&
          (request.status === "Reserved" || request.status === "Borrowed")
      )
      .map((request) => request.id)

    try {
      setReservationsError(null)
      if (eligibleIds.length === 0) {
        throw new Error("No returnable reservations selected")
      }
      await Promise.all(
        eligibleIds.map((id) =>
          requestApi.action(id, "return", managerComment)
        )
      )
      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      reservationSelection.clear()
      setIsBulkReturnOpen(false)
    } catch {
      setReservationsError("Failed to return selected reservations")
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <h2 className="text-3xl font-bold">Reservations</h2>

        {canCreateReservations && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-yellow-400 text-black font-semibold px-4 py-2 rounded"
          >
            + New Reservation
          </button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 overflow-x-auto">
        {isLoadingReservations && (
          <div className="mb-6 rounded border border-gray-200 bg-gray-50 px-4 py-3 text-gray-600">
            Loading reservations...
          </div>
        )}

        {reservationsError && (
          <div className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            {reservationsError}
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search collaborator, part, reference..."
              className="min-w-0 flex-1 rounded border border-gray-300 px-4 py-2 sm:w-[300px] sm:flex-none"
            />
            <FilterPanel
              fields={reservationFilterFields}
              conditions={advancedFilters}
              matchMode={advancedMatchMode}
              onApply={(conditions, mode) => {
                setAdvancedFilters(conditions)
                setAdvancedMatchMode(mode)
              }}
            />
          </div>
          <select
            value={dateSort}
            onChange={(event) =>
              setDateSort(event.target.value as typeof dateSort)
            }
            className="rounded border border-gray-300 px-4 py-2"
            aria-label="Sort reservations by date"
          >
            <option value="latest">Latest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
        <BulkToolbar count={reservationSelection.selectedCount}>
          {canManageReservations && (
            <button
              onClick={() => setIsBulkReturnOpen(true)}
              className="rounded bg-green-600 px-3 py-2 text-sm font-semibold text-white"
            >
              Mark selected returned
            </button>
          )}
        </BulkToolbar>

        <table className="w-full min-w-[1220px]">
          <thead>
            <tr className="border-b bg-gray-100">
              <SelectionHeader
                checked={reservationSelection.allSelected}
                onChange={reservationSelection.toggleAll}
              />
              <th className="text-left py-3 px-2">Collaborator</th>
              <th className="text-left py-3 px-2">Part</th>
              <th className="text-left py-3 px-2">Request Type</th>
              <th className="text-left py-3 px-2">Quantity</th>
              <th className="text-left py-3 px-2">Requested At</th>
              <th className="text-left py-3 px-2">Start Date</th>
              <th className="text-left py-3 px-2">Due Date</th>
              <th className="text-left py-3 px-2">Reason</th>
              <th className="text-left py-3 px-2">Status</th>
              <th className="text-left py-3 px-2">Manager Comment</th>
              <th className="text-left py-3 px-2">Details</th>
              {canManageReservations && (
                <th className="text-left py-3 px-2">Actions</th>
              )}
            </tr>
          </thead>

          <tbody>
            {paginatedRequests.items.map((request) => (
              <tr
                key={request.id}
                className={`border-b border-gray-100 transition hover:bg-gray-50 ${
                  reservationSelection.selectedIds.has(request.id)
                    ? "bg-yellow-50"
                    : ""
                }`}
              >
                <SelectionCell
                  checked={reservationSelection.selectedIds.has(request.id)}
                  onChange={() => reservationSelection.toggle(request.id)}
                  label={`Select reservation ${request.id}`}
                />
                <td className="py-3 px-2 font-medium">
                  {request.collaborator?.name || "Unknown collaborator"}
                </td>
                <td className="py-3 px-2">{request.part?.name || "Unknown part"}</td>
                <td className="py-3 px-2">{request.requestType}</td>
                <td className="py-3 px-2">{request.quantity}</td>
                <td className="whitespace-nowrap py-3 px-2 text-sm text-gray-600">
                  {formatRequestedAt(request.createdAt)}
                </td>
                <td className="py-3 px-2">
                  {getRequestStartDate(request)}
                </td>
                <td className="py-3 px-2">
                  {getRequestDueDate(request)}
                </td>
                <td className="py-3 px-2 text-sm text-gray-600">
                  <TextCell value={request.reason} />
                </td>
                <td className="py-3 px-2">
                  <WorkflowStatusBadge variant="request" status={request.status} />
                </td>
                <td className="py-3 px-2">
                  <TextCell value={request.managerComment} />
                </td>
                <td className="py-3 px-2">
                  <IconButton
                    icon={<Eye className="h-4 w-4" />}
                    label="View request details"
                    onClick={() => setViewingRequestDetails(request)}
                    tone="blue"
                  />
                </td>
                {canManageReservations && (
                  <td className="py-3 px-2">
                    <div className="flex flex-wrap gap-2">
                      {(request.status === "Reserved" ||
                        request.status === "Borrowed") && (
                          <IconButton
                            icon={<RotateCcw className="h-4 w-4" />}
                            label="Mark returned"
                            onClick={() => setPendingReturnRequestId(request.id)}
                            tone="green"
                          />
                        )}
                      {hasReturnReport(request) && (
                        <IconButton
                          icon={<FileText className="h-4 w-4" />}
                          label="View return report"
                          onClick={() => setViewingReturnReport(request)}
                          tone={request.status === "Damaged" ? "red" : "neutral"}
                        />
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}

            {filteredRequests.length === 0 && (
              <tr>
                <td
                  colSpan={canManageReservations ? 13 : 12}
                  className="py-8 text-center text-gray-500"
                >
                  No reservations match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pagination
          page={paginatedRequests.page}
          totalPages={paginatedRequests.totalPages}
          start={paginatedRequests.start}
          end={paginatedRequests.end}
          total={paginatedRequests.total}
          onPageChange={setPage}
        />
      </div>

      {isModalOpen && (
        <ReservationModal
          parts={parts}
          collaborators={collaborators}
          onClose={() => setIsModalOpen(false)}
          onSave={handleCreate}
        />
      )}

      {pendingReturnRequestId !== null && (
        <ActionCommentModal
          title="Mark as Returned"
          message="Add return note."
          confirmLabel="Mark Returned"
          onClose={() => setPendingReturnRequestId(null)}
          onConfirm={(comment) => returnRequest(pendingReturnRequestId, comment)}
        />
      )}
      {isBulkReturnOpen && (
        <BulkConfirmModal
          title="Mark reservations returned"
          message={`Mark ${reservationSelection.selectedCount} selected reservations as returned? Only Reserved and Borrowed rows will be changed.`}
          confirmLabel="Mark returned"
          tone="green"
          commentLabel="Shared return note"
          onClose={() => setIsBulkReturnOpen(false)}
          onConfirm={handleBulkReturn}
        />
      )}

      {viewingReturnReport && (
        <ReturnReportModal
          request={viewingReturnReport}
          onClose={() => setViewingReturnReport(null)}
        />
      )}

      {viewingRequestDetails && (
        <RequestDetailsModal
          request={viewingRequestDetails}
          onClose={() => setViewingRequestDetails(null)}
        />
      )}
    </>
  )
}
