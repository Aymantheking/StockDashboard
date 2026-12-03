import { WorkflowStatusBadge } from "../../shared/components/WorkflowStatusBadge"
import type { PartRequest } from "./requestsTypes"

export function ReturnReportModal({
  request,
  onClose,
}: {
  request: PartRequest
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-[600px]">
        <h3 className="text-2xl font-bold mb-6">Return Report</h3>

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div>
            <p className="text-sm text-gray-600">Part</p>
            <p className="font-semibold">{request.part?.name}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Collaborator</p>
            <p className="font-semibold">{request.collaborator?.name}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Original Quantity</p>
            <p className="font-semibold">{request.quantity}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Status</p>
            <p className="font-semibold">
              <WorkflowStatusBadge variant="request" status={request.status} />
            </p>
          </div>
        </div>

        {request.returnDeclaredAt && (
          <div className="mb-4 p-4 bg-blue-50 rounded">
            <p className="text-sm text-gray-600">Return Declared At</p>
            <p className="font-semibold">{new Date(request.returnDeclaredAt).toLocaleString()}</p>
            {request.returnDeclaredGoodQuantity !== undefined && (
              <>
                <p className="text-sm text-gray-600 mt-2">Declared Good: {request.returnDeclaredGoodQuantity}</p>
                <p className="text-sm text-gray-600">Declared Damaged: {request.returnDeclaredDamagedQuantity}</p>
              </>
            )}
          </div>
        )}

        {request.returnConfirmedAt && (
          <div className="mb-4 p-4 bg-green-50 rounded">
            <p className="text-sm text-gray-600">Return Confirmed At</p>
            <p className="font-semibold">{new Date(request.returnConfirmedAt).toLocaleString()}</p>
            {request.returnConfirmedGoodQuantity !== undefined && (
              <>
                <p className="text-sm text-gray-600 mt-2">Confirmed Good: {request.returnConfirmedGoodQuantity}</p>
                <p className="text-sm text-gray-600">Confirmed Damaged: {request.returnConfirmedDamagedQuantity}</p>
              </>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded hover:bg-gray-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
