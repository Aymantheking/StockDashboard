import { WorkflowStatusBadge } from "../../shared/components/WorkflowStatusBadge"
import { defaultInventoryCategories as missingItemCategories } from "../settings/settingsDefaults"
import { useState } from "react"
import { Eye, FileText, RotateCcw } from "lucide-react"
import { IconButton } from "../../shared/components/IconButton"
import { Pagination } from "../../shared/components/Pagination"
import { TableTextCell as TextCell } from "../../shared/components/TableTextCell"
import { getPageItems } from "../../shared/hooks/usePagination"
import { formatRequestedAt } from "../../shared/utils/formatDate"
import { isHighlightTarget } from "../../shared/utils/navigation"
import type { MissingItemRequest, PartRequest, RequestDetailsItem } from "./requestsTypes"
import { requestApi } from "../../services/api/requestApi"
import {
  type MissingItemRequestInput,
  getApiErrorMessage,
  getRequestStartDate,
  getRequestDueDate,
  sortWorkflowRequests,
  hasReturnReport,
} from "./requestWorkflow"
import { RequestDetailsModal } from "./RequestDetailsModal"
import { ReturnReportModal } from "./ReturnReportModal"
import { MissingItemRequestModal } from "./MissingItemRequestModal"
import { DeclareReturnModal } from "./DeclareReturnModal"

export function MyRequestsPage({
  partRequests,
  missingItemRequests,
  isLoadingRequests,
  requestsError,
  reloadRequests,
  setRequestsError,
  highlightTarget,
  reloadNotificationSummary,
  inventoryCategories = missingItemCategories,
}: {
  partRequests: PartRequest[]
  missingItemRequests: MissingItemRequest[]
  isLoadingRequests: boolean
  requestsError: string | null
  reloadRequests: () => Promise<void>
  setRequestsError: React.Dispatch<React.SetStateAction<string | null>>
  highlightTarget: {
    targetPage: string
    targetSection?: string
    targetId?: number
  } | null
  reloadNotificationSummary: () => Promise<void>
  inventoryCategories?: readonly string[]
}) {
  const [isMissingItemModalOpen, setIsMissingItemModalOpen] = useState(false)
  const [declaringReturnRequest, setDeclaringReturnRequest] =
    useState<PartRequest | null>(null)
  const [viewingReturnReport, setViewingReturnReport] =
    useState<PartRequest | null>(null)
  const [viewingRequestDetails, setViewingRequestDetails] =
    useState<RequestDetailsItem | null>(null)
  const [partPage, setPartPage] = useState(1)
  const [missingPage, setMissingPage] = useState(1)
  const sortedPartRequests = sortWorkflowRequests(partRequests)
  const sortedMissingItemRequests = sortWorkflowRequests(missingItemRequests)
  const paginatedPartRequests = getPageItems(sortedPartRequests, partPage)
  const paginatedMissingRequests = getPageItems(
    sortedMissingItemRequests,
    missingPage
  )

  async function handleMissingItemRequest(input: MissingItemRequestInput) {
    try {
      setRequestsError(null)

      await requestApi.createMissing(input)

      await reloadRequests()
      await reloadNotificationSummary()
      return null
    } catch (error) {
      return getApiErrorMessage(error, "Failed to submit missing item request")
    }
  }

  async function handleDeclareReturn(input: {
    goodQuantity: number
    damagedQuantity: number
    comment: string
  }) {
    if (!declaringReturnRequest) {
      return
    }

    try {
      setRequestsError(null)

      await requestApi.declareReturn(declaringReturnRequest.id, input)

      await reloadRequests()
      await reloadNotificationSummary()
      setDeclaringReturnRequest(null)
    } catch {
      setRequestsError("Failed to declare return")
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <h2 className="text-3xl font-bold">My Requests</h2>

        <button
          onClick={() => setIsMissingItemModalOpen(true)}
          className="bg-yellow-400 text-black font-semibold px-4 py-2 rounded"
        >
          Request Missing Item
        </button>
      </div>

      <div
        id="MyPartRequests"
        className={`bg-white rounded-lg shadow p-6 mb-8 overflow-x-auto ${isHighlightTarget(highlightTarget, "My Requests", "MyPartRequests")
          ? "ring-4 ring-yellow-300"
          : ""
          }`}
      >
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

        <h3 className="text-xl font-bold mb-4">Part Requests</h3>
        <table className="w-full min-w-[860px]">
          <thead>
            <tr className="border-b bg-gray-100">
              <th className="text-left py-3 px-2">Part</th>
              <th className="text-left py-3 px-2">Type</th>
              <th className="text-left py-3 px-2">Quantity</th>
              <th className="text-left py-3 px-2">Requested At</th>
              <th className="text-left py-3 px-2">Start / Usage Date</th>
              <th className="text-left py-3 px-2">Due Date</th>
              <th className="text-left py-3 px-2">Reason</th>
              <th className="text-left py-3 px-2">Status</th>
              <th className="text-left py-3 px-2">Manager Comment</th>
              <th className="text-left py-3 px-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginatedPartRequests.items.map((request) => (
              <tr
                id={`MyPartRequests-${request.id}`}
                key={request.id}
                className={`border-b border-gray-100 transition hover:bg-gray-50 ${isHighlightTarget(
                  highlightTarget,
                  "My Requests",
                  "MyPartRequests",
                  request.id
                )
                  ? "bg-yellow-100"
                  : ""
                  }`}
              >
                <td className="py-3 px-2 font-medium">
                  {request.part?.name || "Unknown"}
                </td>
                <td className="py-3 px-2">{request.requestType}</td>
                <td className="py-3 px-2">{request.quantity}</td>
                <td className="whitespace-nowrap px-2 py-3 text-sm text-gray-600">
                  {formatRequestedAt(request.createdAt)}
                </td>
                <td className="py-3 px-2">{getRequestStartDate(request)}</td>
                <td className="py-3 px-2">{getRequestDueDate(request)}</td>
                <td className="py-3 px-2 text-sm text-gray-600">
                  <TextCell value={request.reason} />
                </td>
                <td className="py-3 px-2">
                  <WorkflowStatusBadge variant="request" status={request.status} />
                </td>
                <td className="py-3 px-2">
                  <TextCell value={request.managerComment} />
                </td>
                <td className="w-28 py-3 px-2">
                  <div className="flex items-center gap-2">
                    <IconButton
                      icon={<Eye className="h-4 w-4" />}
                      label="View request details"
                      onClick={() => setViewingRequestDetails(request)}
                      tone="blue"
                    />
                    {(request.status === "Reserved" ||
                      request.status === "Borrowed") && (
                        <IconButton
                          icon={<RotateCcw className="h-4 w-4" />}
                          label="Declare return"
                          onClick={() => setDeclaringReturnRequest(request)}
                          tone="blue"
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
        id="MyMissingItemRequests"
        className={`bg-white rounded-lg shadow p-6 overflow-x-auto ${isHighlightTarget(
          highlightTarget,
          "My Requests",
          "MyMissingItemRequests"
        )
          ? "ring-4 ring-yellow-300"
          : ""
          }`}
      >
        <h3 className="text-xl font-bold mb-4">Missing Item Requests</h3>
        <table className="w-full min-w-[860px]">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <th className="text-left py-3 px-2">Item</th>
              <th className="text-left py-3 px-2">Category</th>
              <th className="text-left py-3 px-2">Quantity</th>
              <th className="text-left py-3 px-2">Requested At</th>
              <th className="text-left py-3 px-2">Needed Date</th>
              <th className="text-left py-3 px-2">Reason</th>
              <th className="text-left py-3 px-2">Status</th>
              <th className="text-left py-3 px-2">Manager Comment</th>
              <th className="text-left py-3 px-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {paginatedMissingRequests.items.map((request) => (
              <tr
                id={`MyMissingItemRequests-${request.id}`}
                key={request.id}
                className={`border-b hover:bg-gray-50 ${isHighlightTarget(
                  highlightTarget,
                  "My Requests",
                  "MyMissingItemRequests",
                  request.id
                )
                  ? "bg-yellow-100"
                  : ""
                  }`}
              >
                <td className="py-3 px-2 font-medium">{request.itemName}</td>
                <td className="py-3 px-2">{request.category}</td>
                <td className="py-3 px-2">{request.quantityNeeded}</td>
                <td className="whitespace-nowrap px-2 py-3 text-sm text-gray-600">
                  {formatRequestedAt(request.createdAt)}
                </td>
                <td className="py-3 px-2">{request.neededDate}</td>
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

      {isMissingItemModalOpen && (
        <MissingItemRequestModal
          inventoryCategories={inventoryCategories}
          onClose={() => setIsMissingItemModalOpen(false)}
          onSave={handleMissingItemRequest}
        />
      )}

      {declaringReturnRequest && (
        <DeclareReturnModal
          request={declaringReturnRequest}
          onClose={() => setDeclaringReturnRequest(null)}
          onDeclare={handleDeclareReturn}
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
