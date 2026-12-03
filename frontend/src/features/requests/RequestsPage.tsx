import { WorkflowStatusBadge } from "../../shared/components/WorkflowStatusBadge"
import { divisions, collaboratorGroups } from "../../shared/types/organization"
import { useState } from "react"
import { CheckCircle, ClipboardCheck, Eye, FileText, XCircle } from "lucide-react"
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
import { formatRequestedAt } from "../../shared/utils/formatDate"
import { isHighlightTarget } from "../../shared/utils/navigation"
import type {
  MissingItemRequest,
  PartRequest,
  RequestDetailsItem,
  RequestStatus,
} from "./requestsTypes"
import { requestApi } from "../../services/api/requestApi"
import {
  getRequestStartDate,
  getRequestDueDate,
  hasReturnReport,
  isMissingItemRequest,
  getActionCommentConfig,
} from "./requestWorkflow"
import { ActionCommentModal } from "./ActionCommentModal"
import { RequestDetailsModal } from "./RequestDetailsModal"
import { ConfirmReturnModal } from "./ConfirmReturnModal"
import { ReturnReportModal } from "./ReturnReportModal"

export function RequestsPage({
  partRequests,
  missingItemRequests,
  isLoadingRequests,
  requestsError,
  reloadParts,
  reloadPurchases,
  reloadRequests,
  reloadAnalytics,
  setRequestsError,
  canApproveRequests,
  highlightTarget,
  reloadNotificationSummary,
}: {
  partRequests: PartRequest[]
  missingItemRequests: MissingItemRequest[]
  isLoadingRequests: boolean
  requestsError: string | null
  reloadParts: () => Promise<void>
  reloadPurchases: () => Promise<void>
  reloadRequests: () => Promise<void>
  reloadAnalytics: () => Promise<void>
  setRequestsError: React.Dispatch<React.SetStateAction<string | null>>
  canApproveRequests: boolean
  highlightTarget: {
    targetPage: string
    targetSection?: string
    targetId?: number
  } | null
  reloadNotificationSummary: () => Promise<void>
}) {
  const [pendingPartAction, setPendingPartAction] = useState<{
    id: number
    action: "approve" | "reject" | "return" | "mark-damaged"
  } | null>(null)
  const [pendingMissingAction, setPendingMissingAction] = useState<{
    id: number
    action: "approve" | "reject"
  } | null>(null)
  const [confirmingReturnRequest, setConfirmingReturnRequest] =
    useState<PartRequest | null>(null)
  const [viewingReturnReport, setViewingReturnReport] =
    useState<PartRequest | null>(null)
  const [viewingRequestDetails, setViewingRequestDetails] =
    useState<RequestDetailsItem | null>(null)
  const [bulkRequestAction, setBulkRequestAction] = useState<{
    target: "part" | "missing"
    action: "approve" | "reject"
  } | null>(null)
  const [partPage, setPartPage] = useState(1)
  const [missingPage, setMissingPage] = useState(1)
  const [search, setSearch] = useState("")
  const [dateSort, setDateSort] = useState<"oldest" | "latest">("oldest")
  const [advancedFilters, setAdvancedFilters] = useState<FilterCondition[]>([])
  const [advancedMatchMode, setAdvancedMatchMode] =
    useState<FilterMatchMode>("all")
  const normalizedSearch = search.trim().toLowerCase()
  const requestFilterFields: FilterField<PartRequest | MissingItemRequest>[] = [
    { key: "collaborator", label: "Collaborator", type: "text", getValue: (item) => item.collaborator?.name },
    { key: "part", label: "Part", type: "text", getValue: (item) => "itemName" in item ? `${item.itemName} ${item.reference}` : `${item.part?.name || ""} ${item.part?.reference || ""}` },
    { key: "type", label: "Type", type: "select", options: ["Reservation", "Borrow", "Missing Item"], getValue: (item) => "itemName" in item ? "Missing Item" : item.requestType },
    { key: "quantity", label: "Quantity", type: "number", getValue: (item) => "quantityNeeded" in item ? item.quantityNeeded : item.quantity },
    { key: "requestedAt", label: "Requested At", type: "date", getValue: (item) => item.createdAt },
    { key: "date", label: "Start / Usage Date", type: "date", getValue: (item) => "neededDate" in item ? item.neededDate : item.startDate || item.usageDate },
    { key: "dueDate", label: "Due Date", type: "date", getValue: (item) => "neededDate" in item ? item.neededDate : item.dueDate },
    { key: "status", label: "Status", type: "select", options: ["Pending", "Return Pending"], getValue: (item) => item.status },
    { key: "division", label: "Division", type: "select", options: divisions, getValue: (item) => item.collaborator?.division },
    { key: "group", label: "Group", type: "select", options: collaboratorGroups, getValue: (item) => item.collaborator?.group },
  ]
  const sortByRequestedAt = <
    T extends { id: number; status: RequestStatus; createdAt?: string },
  >(
    items: T[]
  ) =>
    [...items].sort((first, second) => {
      const firstRank = first.status === "Pending" ? 0 : 1
      const secondRank = second.status === "Pending" ? 0 : 1
      if (firstRank !== secondRank) {
        return firstRank - secondRank
      }

      const firstTime = first.createdAt
        ? new Date(first.createdAt).getTime()
        : first.id
      const secondTime = second.createdAt
        ? new Date(second.createdAt).getTime()
        : second.id
      return dateSort === "oldest"
        ? firstTime - secondTime
        : secondTime - firstTime
    })
  const sortedPartRequests = sortByRequestedAt(
    applyFilterConditions(partRequests.filter((request) => {
      const isActionable =
        request.status === "Pending" || request.status === "Return Pending"
      const matchesSearch =
        !normalizedSearch ||
        (request.collaborator?.name || "")
          .toLowerCase()
          .includes(normalizedSearch) ||
        (request.part?.name || "").toLowerCase().includes(normalizedSearch) ||
        (request.part?.reference || "").toLowerCase().includes(normalizedSearch)
      return isActionable && matchesSearch
    }), requestFilterFields, advancedFilters, advancedMatchMode)
  )
  const sortedMissingItemRequests = sortByRequestedAt(
    applyFilterConditions(missingItemRequests.filter((request) => {
      const matchesSearch =
        !normalizedSearch ||
        (request.collaborator?.name || "")
          .toLowerCase()
          .includes(normalizedSearch) ||
        request.itemName.toLowerCase().includes(normalizedSearch) ||
        request.reference.toLowerCase().includes(normalizedSearch)
      return request.status === "Pending" && matchesSearch
    }), requestFilterFields, advancedFilters, advancedMatchMode)
  )
  const paginatedPartRequests = getPageItems(sortedPartRequests, partPage)
  const paginatedMissingRequests = getPageItems(
    sortedMissingItemRequests,
    missingPage
  )
  const partRequestSelection = usePageSelection(
    paginatedPartRequests.items,
    partPage
  )
  const missingRequestSelection = usePageSelection(
    paginatedMissingRequests.items,
    missingPage
  )

  async function handlePartRequestAction(
    id: number,
    action: "approve" | "reject" | "return" | "mark-damaged",
    managerComment = ""
  ) {
    try {
      setRequestsError(null)

      await requestApi.action(id, action, managerComment)

      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      setPendingPartAction(null)
      setViewingRequestDetails(null)
    } catch {
      setRequestsError("Failed to update request")
    }
  }

  async function handleMissingItemAction(
    id: number,
    action: "approve" | "reject",
    managerComment = ""
  ) {
    try {
      setRequestsError(null)

      await requestApi.missingAction(id, action, managerComment)

      await reloadRequests()
      await reloadPurchases()
      await reloadNotificationSummary()
      setPendingMissingAction(null)
      setViewingRequestDetails(null)
    } catch {
      setRequestsError("Failed to update missing item request")
    }
  }

  async function handleConfirmReturn(input: {
    confirmedGoodQuantity: number
    confirmedDamagedQuantity: number
    managerComment: string
  }) {
    if (!confirmingReturnRequest) {
      return
    }

    try {
      setRequestsError(null)

      await requestApi.confirmReturn(confirmingReturnRequest.id, input)

      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      setConfirmingReturnRequest(null)
    } catch {
      setRequestsError("Failed to confirm return")
    }
  }

  async function handleBulkRequestAction(managerComment: string) {
    if (!bulkRequestAction) {
      return
    }

    const selection =
      bulkRequestAction.target === "part"
        ? partRequestSelection
        : missingRequestSelection
    const pageItems =
      bulkRequestAction.target === "part"
        ? paginatedPartRequests.items
        : paginatedMissingRequests.items
    const ids = pageItems
      .filter(
        (request) =>
          request.status === "Pending" &&
          selection.selectedIds.has(request.id)
      )
      .map((request) => request.id)

    try {
      setRequestsError(null)
      if (ids.length === 0) {
        throw new Error("No pending requests selected")
      }
      await Promise.all(
        ids.map((id) =>
          bulkRequestAction.target === "part"
            ? requestApi.action(id, bulkRequestAction.action, managerComment)
            : requestApi.missingAction(
                id,
                bulkRequestAction.action,
                managerComment
              )
        )
      )
      await reloadRequests()
      await reloadParts()
      await reloadAnalytics()
      await reloadNotificationSummary()
      selection.clear()
      setBulkRequestAction(null)
    } catch {
      setRequestsError("Failed to update selected requests")
    }
  }

  const activePartActionConfig = pendingPartAction
    ? getActionCommentConfig(pendingPartAction.action)
    : null
  const activeMissingActionConfig = pendingMissingAction
    ? getActionCommentConfig(pendingMissingAction.action)
    : null

  return (
    <>
      <h2 className="text-3xl font-bold mb-8">Requests</h2>

      <div
        id="PartRequests"
        className={`bg-white rounded-lg shadow p-6 mb-8 overflow-x-auto ${isHighlightTarget(highlightTarget, "Requests", "PartRequests")
          ? "ring-4 ring-yellow-300"
          : ""
          }`}
      >
        <h3 className="text-xl font-bold mb-4">Part Requests</h3>

        {isLoadingRequests && (
          <div className="mb-6 rounded border border-gray-200 bg-gray-50 px-4 py-3 text-gray-600">
            Loading requests...
          </div>
        )}

        {requestsError && (
          <div className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            {requestsError}
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="search"
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPartPage(1); setMissingPage(1) }}
              placeholder="Search collaborator, part, reference..."
              className="min-w-0 flex-1 rounded border border-gray-300 px-4 py-2 sm:w-[300px] sm:flex-none"
            />
            <FilterPanel
              fields={requestFilterFields}
              conditions={advancedFilters}
              matchMode={advancedMatchMode}
              onApply={(conditions, mode) => {
                setAdvancedFilters(conditions)
                setAdvancedMatchMode(mode)
                setPartPage(1)
                setMissingPage(1)
              }}
            />
          </div>
          <select
            value={dateSort}
            onChange={(event) => {
              setDateSort(event.target.value as "oldest" | "latest")
              setPartPage(1)
              setMissingPage(1)
            }}
            className="rounded border border-gray-300 bg-white px-4 py-2"
          >
            <option value="oldest">Oldest first</option>
            <option value="latest">Latest first</option>
          </select>
        </div>

        <BulkToolbar count={partRequestSelection.selectedCount}>
          {canApproveRequests && (
            <>
              <button
                onClick={() =>
                  setBulkRequestAction({ target: "part", action: "approve" })
                }
                className="rounded bg-yellow-400 px-3 py-2 text-sm font-semibold text-black"
              >
                Approve selected pending
              </button>
              <button
                onClick={() =>
                  setBulkRequestAction({ target: "part", action: "reject" })
                }
                className="rounded bg-red-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Reject selected pending
              </button>
            </>
          )}
        </BulkToolbar>
        <table className="w-full min-w-[1240px]">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <SelectionHeader
                checked={partRequestSelection.allSelected}
                onChange={partRequestSelection.toggleAll}
              />
              <th className="px-3 py-3 text-left">Collaborator</th>
              <th className="px-3 py-3 text-left">Part</th>
              <th className="px-3 py-3 text-left">Type</th>
              <th className="px-3 py-3 text-left">Quantity</th>
              <th className="px-3 py-3 text-left">Requested At</th>
              <th className="px-3 py-3 text-left">Start / Usage Date</th>
              <th className="px-3 py-3 text-left">Due Date</th>
              <th className="px-3 py-3 text-left">Reason</th>
              <th className="px-3 py-3 text-left">Status</th>
              <th className="px-3 py-3 text-left">Comment</th>
              {canApproveRequests && (
                <th className="px-3 py-3 text-left">Actions</th>
              )}
            </tr>
          </thead>

          <tbody>
            {paginatedPartRequests.items.map((request) => (
              <tr
                id={`PartRequests-${request.id}`}
                key={request.id}
                className={`border-b border-gray-100 transition hover:bg-gray-50 ${
                  partRequestSelection.selectedIds.has(request.id)
                    ? "bg-yellow-50"
                    : ""
                } ${isHighlightTarget(
                  highlightTarget,
                  "Requests",
                  "PartRequests",
                  request.id
                )
                  ? "bg-yellow-100"
                  : ""
                  }`}
              >
                <SelectionCell
                  checked={partRequestSelection.selectedIds.has(request.id)}
                  onChange={() => partRequestSelection.toggle(request.id)}
                  label={`Select request ${request.id}`}
                />
                <td className="px-3 py-4 font-medium">
                  {request.collaborator?.name || "Unknown"}
                </td>
                <td className="px-3 py-4">{request.part?.name || "Unknown"}</td>
                <td className="px-3 py-4">{request.requestType}</td>
                <td className="px-3 py-4">{request.quantity}</td>
                <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-600">
                  {formatRequestedAt(request.createdAt)}
                </td>
                <td className="px-3 py-4">{getRequestStartDate(request)}</td>
                <td className="px-3 py-4">{getRequestDueDate(request)}</td>
                <td className="max-w-56 px-3 py-4 text-sm text-gray-600">
                  <TextCell value={request.reason} />
                </td>
                <td className="px-3 py-4">
                  <WorkflowStatusBadge variant="request" status={request.status} />
                </td>
                <td className="max-w-48 px-3 py-4 text-sm text-gray-600">
                  <TextCell value={request.managerComment} />
                </td>
                {canApproveRequests && (
                  <td className="px-3 py-4">
                    <div className="flex flex-wrap gap-2">
                      <IconButton
                        icon={<Eye className="h-4 w-4" />}
                        label="View request details"
                        onClick={() => setViewingRequestDetails(request)}
                        tone="blue"
                      />
                      {request.status === "Pending" && (
                        <>
                          <IconButton
                            icon={<CheckCircle className="h-4 w-4" />}
                            label="Approve request"
                            onClick={() =>
                              setPendingPartAction({
                                id: request.id,
                                action: "approve",
                              })
                            }
                            tone="yellow"
                          />
                          <IconButton
                            icon={<XCircle className="h-4 w-4" />}
                            label="Reject request"
                            onClick={() =>
                              setPendingPartAction({
                                id: request.id,
                                action: "reject",
                              })
                            }
                            tone="red"
                          />
                        </>
                      )}

                      {request.status === "Return Pending" && (
                        <IconButton
                          icon={<ClipboardCheck className="h-4 w-4" />}
                          label="Confirm return"
                          onClick={() => setConfirmingReturnRequest(request)}
                          tone="yellow"
                        />
                      )}
                      {hasReturnReport(request) && (
                        <IconButton
                          icon={<FileText className="h-4 w-4" />}
                          label="View return report"
                          onClick={() => setViewingReturnReport(request)}
                          tone={
                            request.status === "Damaged" ? "red" : "neutral"
                          }
                        />
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination
          page={paginatedPartRequests.page}
          totalPages={paginatedPartRequests.totalPages}
          start={paginatedPartRequests.start}
          end={paginatedPartRequests.end}
          total={paginatedPartRequests.total}
          onPageChange={setPartPage}
        />
      </div>

      <div
        id="MissingItemRequests"
        className={`bg-white rounded-lg shadow p-6 overflow-x-auto ${isHighlightTarget(highlightTarget, "Requests", "MissingItemRequests")
          ? "ring-4 ring-yellow-300"
          : ""
          }`}
      >
        <h3 className="text-xl font-bold mb-4">Missing Item Requests</h3>
        <BulkToolbar count={missingRequestSelection.selectedCount}>
          {canApproveRequests && (
            <>
              <button
                onClick={() =>
                  setBulkRequestAction({ target: "missing", action: "approve" })
                }
                className="rounded bg-yellow-400 px-3 py-2 text-sm font-semibold text-black"
              >
                Approve selected pending
              </button>
              <button
                onClick={() =>
                  setBulkRequestAction({ target: "missing", action: "reject" })
                }
                className="rounded bg-red-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Reject selected pending
              </button>
            </>
          )}
        </BulkToolbar>
        <table className="w-full min-w-[1180px]">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <SelectionHeader
                checked={missingRequestSelection.allSelected}
                onChange={missingRequestSelection.toggleAll}
              />
              <th className="px-3 py-3 text-left">Collaborator</th>
              <th className="px-3 py-3 text-left">Item</th>
              <th className="px-3 py-3 text-left">Category</th>
              <th className="px-3 py-3 text-left">Manufacturer</th>
              <th className="px-3 py-3 text-left">Reference</th>
              <th className="px-3 py-3 text-left">Quantity</th>
              <th className="px-3 py-3 text-left">Requested At</th>
              <th className="px-3 py-3 text-left">Needed Date</th>
              <th className="px-3 py-3 text-left">Reason</th>
              <th className="px-3 py-3 text-left">Status</th>
              <th className="px-3 py-3 text-left">Comment</th>
              {canApproveRequests && (
                <th className="px-3 py-3 text-left">Actions</th>
              )}
            </tr>
          </thead>

          <tbody>
            {paginatedMissingRequests.items.map((request) => (
              <tr
                id={`MissingItemRequests-${request.id}`}
                key={request.id}
                className={`border-b border-gray-100 transition hover:bg-gray-50 ${
                  missingRequestSelection.selectedIds.has(request.id)
                    ? "bg-yellow-50"
                    : ""
                } ${isHighlightTarget(
                  highlightTarget,
                  "Requests",
                  "MissingItemRequests",
                  request.id
                )
                  ? "bg-yellow-100"
                  : ""
                  }`}
              >
                <SelectionCell
                  checked={missingRequestSelection.selectedIds.has(request.id)}
                  onChange={() => missingRequestSelection.toggle(request.id)}
                  label={`Select missing item request ${request.id}`}
                />
                <td className="px-3 py-4 font-medium">
                  {request.collaborator?.name || "Unknown"}
                </td>
                <td className="px-3 py-4">{request.itemName}</td>
                <td className="px-3 py-4">{request.category || "N/A"}</td>
                <td className="px-3 py-4">{request.manufacturer || "N/A"}</td>
                <td className="px-3 py-4">{request.reference || "N/A"}</td>
                <td className="px-3 py-4">{request.quantityNeeded}</td>
                <td className="whitespace-nowrap px-3 py-4 text-sm text-gray-600">
                  {formatRequestedAt(request.createdAt)}
                </td>
                <td className="px-3 py-4">{request.neededDate}</td>
                <td className="px-3 py-4 text-sm text-gray-600">
                  <TextCell value={request.reason} />
                </td>
                <td className="px-3 py-4">
                  <WorkflowStatusBadge variant="request" status={request.status} />
                </td>
                <td className="max-w-48 px-3 py-4 text-sm text-gray-600">
                  <TextCell value={request.managerComment} />
                </td>
                {canApproveRequests && (
                  <td className="px-3 py-4">
                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<Eye className="h-4 w-4" />}
                        label="View request details"
                        onClick={() => setViewingRequestDetails(request)}
                        tone="blue"
                      />
                      {request.status === "Pending" && (
                        <>
                          <IconButton
                            icon={<CheckCircle className="h-4 w-4" />}
                            label="Approve missing item request"
                            onClick={() =>
                              setPendingMissingAction({
                                id: request.id,
                                action: "approve",
                              })
                            }
                            tone="yellow"
                          />
                          <IconButton
                            icon={<XCircle className="h-4 w-4" />}
                            label="Reject missing item request"
                            onClick={() =>
                              setPendingMissingAction({
                                id: request.id,
                                action: "reject",
                              })
                            }
                            tone="red"
                          />
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination
          page={paginatedMissingRequests.page}
          totalPages={paginatedMissingRequests.totalPages}
          start={paginatedMissingRequests.start}
          end={paginatedMissingRequests.end}
          total={paginatedMissingRequests.total}
          onPageChange={setMissingPage}
        />
      </div>

      {pendingPartAction && activePartActionConfig && (
        <ActionCommentModal
          title={activePartActionConfig.title}
          message={activePartActionConfig.message}
          confirmLabel={activePartActionConfig.confirmLabel}
          isCommentRequired={activePartActionConfig.isCommentRequired}
          onClose={() => setPendingPartAction(null)}
          onConfirm={(comment) =>
            handlePartRequestAction(
              pendingPartAction.id,
              pendingPartAction.action,
              comment
            )
          }
        />
      )}
      {bulkRequestAction && (
        <BulkConfirmModal
          title={`${bulkRequestAction.action === "approve" ? "Approve" : "Reject"} selected requests`}
          message={`${bulkRequestAction.action === "approve" ? "Approve" : "Reject"} ${
            bulkRequestAction.target === "part"
              ? partRequestSelection.selectedCount
              : missingRequestSelection.selectedCount
          } selected requests? Only pending rows will be changed.`}
          confirmLabel={
            bulkRequestAction.action === "approve"
              ? "Approve selected"
              : "Reject selected"
          }
          tone={bulkRequestAction.action === "approve" ? "yellow" : "red"}
          commentLabel={
            bulkRequestAction.action === "reject"
              ? "Shared rejection comment"
              : undefined
          }
          commentRequired={bulkRequestAction.action === "reject"}
          onClose={() => setBulkRequestAction(null)}
          onConfirm={handleBulkRequestAction}
        />
      )}

      {viewingRequestDetails && (
        <RequestDetailsModal
          request={viewingRequestDetails}
          canManage={canApproveRequests}
          onClose={() => setViewingRequestDetails(null)}
          onApprove={(comment) => {
            if (isMissingItemRequest(viewingRequestDetails)) {
              return handleMissingItemAction(
                viewingRequestDetails.id,
                "approve",
                comment
              )
            }
            return handlePartRequestAction(
              viewingRequestDetails.id,
              "approve",
              comment
            )
          }}
          onReject={(comment) => {
            if (isMissingItemRequest(viewingRequestDetails)) {
              return handleMissingItemAction(
                viewingRequestDetails.id,
                "reject",
                comment
              )
            }
            return handlePartRequestAction(
              viewingRequestDetails.id,
              "reject",
              comment
            )
          }}
        />
      )}

      {pendingMissingAction && activeMissingActionConfig && (
        <ActionCommentModal
          title={activeMissingActionConfig.title}
          message={activeMissingActionConfig.message}
          confirmLabel={activeMissingActionConfig.confirmLabel}
          isCommentRequired={activeMissingActionConfig.isCommentRequired}
          onClose={() => setPendingMissingAction(null)}
          onConfirm={(comment) =>
            handleMissingItemAction(
              pendingMissingAction.id,
              pendingMissingAction.action,
              comment
            )
          }
        />
      )}

      {confirmingReturnRequest && (
        <ConfirmReturnModal
          request={confirmingReturnRequest}
          onClose={() => setConfirmingReturnRequest(null)}
          onConfirm={handleConfirmReturn}
        />
      )}

      {viewingReturnReport && (
        <ReturnReportModal
          request={viewingReturnReport}
          onClose={() => setViewingReturnReport(null)}
        />
      )}
    </>
  )
}
