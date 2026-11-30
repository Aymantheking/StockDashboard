import { useState } from "react"
import type { PartRequest } from "./requestsTypes"

export function DeclareReturnModal({
  request,
  onClose,
  onDeclare,
}: {
  request: PartRequest
  onClose: () => void
  onDeclare: (input: {
    goodQuantity: number
    damagedQuantity: number
    comment: string
  }) => void | Promise<void>
}) {
  const [goodQuantity, setGoodQuantity] = useState(request.quantity)
  const [damagedQuantity, setDamagedQuantity] = useState(0)
  const [comment, setComment] = useState("")
  const totalQuantity = goodQuantity + damagedQuantity

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-[450px]">
        <h3 className="text-xl font-bold mb-4">Declare Return</h3>

        <div className="mb-4 p-4 bg-gray-50 rounded">
          <p className="text-sm text-gray-600">
            Item: <span className="font-semibold">{request.part?.name}</span>
          </p>
          <p className="text-sm text-gray-600">
            Total quantity borrowed: <span className="font-semibold">{request.quantity}</span>
          </p>
        </div>

        <div className="space-y-4 mb-6">
          <div>
            <label className="block text-sm font-medium mb-1">Good Quantity</label>
            <input
              type="number"
              min={0}
              max={request.quantity}
              value={goodQuantity}
              onChange={(e) =>
                setGoodQuantity(Math.max(0, Math.min(request.quantity, Number(e.target.value))))
              }
              className="w-full border rounded px-4 py-2"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Damaged Quantity</label>
            <input
              type="number"
              min={0}
              max={request.quantity - goodQuantity}
              value={damagedQuantity}
              onChange={(e) =>
                setDamagedQuantity(Math.max(0, Math.min(request.quantity - goodQuantity, Number(e.target.value))))
              }
              className="w-full border rounded px-4 py-2"
            />
          </div>

          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add comments about the return..."
            className="w-full border rounded px-4 py-2 h-20 resize-none"
          />
        </div>

        {totalQuantity !== request.quantity && (
          <p className="text-sm text-red-600 mb-4">
            Total ({totalQuantity}) does not match borrowed quantity ({request.quantity})
          </p>
        )}

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onDeclare({
                goodQuantity,
                damagedQuantity,
                comment,
              })
              onClose()
            }}
            disabled={totalQuantity !== request.quantity}
            className="px-4 py-2 bg-green-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-green-700"
          >
            Declare Return
          </button>
        </div>
      </div>
    </div>
  )
}
