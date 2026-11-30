import { WorkflowStatusBadge } from "../../shared/components/WorkflowStatusBadge"
import { useState } from "react"
import type { RequestDetailsItem } from "./requestsTypes"
import { isMissingItemRequest } from "./requestWorkflow"
import { ActionCommentModal } from "./ActionCommentModal"

export function RequestDetailsModal({
  request,
  canManage = false,
  onClose,
  onApprove,
  onReject,
}: {
  request: RequestDetailsItem
  canManage?: boolean
  onClose: () => void
  onApprove?: (comment: string) => void | Promise<void>
  onReject?: (comment: string) => void | Promise<void>
}) {
  const [showApproveComment, setShowApproveComment] = useState(false)
  const [showRejectComment, setShowRejectComment] = useState(false)
  const isMissing = isMissingItemRequest(request)

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-[600px] max-h-[80vh] overflow-y-auto">
        <h3 className="text-2xl font-bold mb-6">Request Details</h3>

        <div className="grid grid-cols-2 gap-4 mb-6">
          {isMissing ? (
            <>
              <div>
                <p className="text-sm text-gray-600">Item Name</p>
                <p className="font-semibold">{request.itemName}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Category</p>
                <p className="font-semibold">{request.category || "N/A"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Quantity Needed</p>
                <p className="font-semibold">{request.quantityNeeded}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Needed Date</p>
                <p className="font-semibold">{request.neededDate}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Manufacturer</p>
                <p className="font-semibold">{request.manufacturer || "N/A"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Reference</p>
                <p className="font-semibold">{request.reference || "N/A"}</p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-sm text-gray-600">Part</p>
                <p className="font-semibold">{request.part?.name || "Unknown"}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Type</p>
                <p className="font-semibold">{request.requestType}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Quantity</p>
                <p className="font-semibold">{request.quantity}</p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Due Date</p>
                <p className="font-semibold">{request.dueDate}</p>
              </div>
            </>
          )}

          <div>
            <p className="text-sm text-gray-600">Collaborator</p>
            <p className="font-semibold">{request.collaborator?.name || "Unknown"}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Status</p>
            <p className="font-semibold">
              <WorkflowStatusBadge variant="request" status={request.status} />
            </p>
          </div>
        </div>

        <div className="mb-6">
          <p className="text-sm text-gray-600">Reason</p>
          <p className="font-semibold break-words">{request.reason || "-"}</p>
        </div>

        {request.managerComment && (
          <div className="mb-6">
            <p className="text-sm text-gray-600">Manager Comment</p>
            <p className="font-semibold break-words">{request.managerComment}</p>
          </div>
        )}

        <div className="flex justify-end gap-3">
          {canManage && request.status === "Pending" && (
            <>
              <button
                onClick={() => setShowRejectComment(true)}
                className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
              >
                Reject
              </button>
              <button
                onClick={() => setShowApproveComment(true)}
                className="px-4 py-2 bg-yellow-400 text-black font-semibold rounded hover:bg-yellow-500"
              >
                Approve
              </button>
            </>
          )}
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded hover:bg-gray-50"
          >
            Close
          </button>
        </div>
      </div>

      {showApproveComment && onApprove && (
        <ActionCommentModal
          title="Approve Request"
          message="Add approval comment (optional)"
          confirmLabel="Approve"
          tone="yellow"
          onClose={() => setShowApproveComment(false)}
          onConfirm={(comment) => {
            onApprove(comment)
            onClose()
          }}
        />
      )}

      {showRejectComment && onReject && (
        <ActionCommentModal
          title="Reject Request"
          message="Add rejection reason (optional)"
          confirmLabel="Reject"
          tone="red"
          onClose={() => setShowRejectComment(false)}
          onConfirm={(comment) => {
            onReject(comment)
            onClose()
          }}
        />
      )}
    </div>
  )
}
