import { useState } from "react"
import { type CreatePurchaseInput } from "../../services/api/purchaseApi"
import { PrioritySelector } from "../purchases/PrioritySelector"
import type { PurchasePriority } from "../purchases/purchasesTypes"
import type { Part } from "./inventoryTypes"

export function BuyPartModal({
  part,
  onClose,
  onSave,
}: {
  part: Part
  onClose: () => void
  onSave: (purchase: CreatePurchaseInput) => void | Promise<void>
}) {
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState("")
  const [priority, setPriority] = useState<PurchasePriority>("Medium")
  const hasInvalidQuantity = quantity <= 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
        <h3 className="mb-2 text-2xl font-bold">Buy Part</h3>
        <p className="mb-6 text-gray-600">
          Create a purchase request for {part.name}.
        </p>

        <div className="space-y-4">
          <input
            value={`${part.name} (${part.reference || "N/A"})`}
            className="w-full rounded border bg-gray-100 px-4 py-2"
            disabled
          />
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="w-full rounded border px-4 py-2"
          />
          {hasInvalidQuantity && (
            <p className="text-sm text-red-600">
              Quantity must be greater than 0
            </p>
          )}
          <PrioritySelector value={priority} onChange={setPriority} />
          <textarea
            placeholder="Reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="min-h-28 w-full rounded border px-4 py-2"
          />
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="rounded border px-4 py-2">
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                sourcePartId: part.id,
                itemName: part.name,
                category: part.category,
                manufacturer: part.manufacturer,
                reference: part.reference,
                quantity,
                reason,
                priority,
              })
            }
            disabled={hasInvalidQuantity || !reason.trim()}
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-60"
          >
            Create Purchase
          </button>
        </div>
      </div>
    </div>
  )
}

export function BulkBuyPartsModal({
  parts,
  onClose,
  onSave,
}: {
  parts: Part[]
  onClose: () => void
  onSave: (input: {
    quantity: number
    reason: string
    priority: PurchasePriority
  }) => void | Promise<void>
}) {
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState("")
  const [priority, setPriority] = useState<PurchasePriority>("Medium")
  const hasInvalidQuantity = quantity <= 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
        <h3 className="mb-2 text-2xl font-bold">Buy Selected Parts</h3>
        <p className="mb-4 text-gray-600">
          Create purchase requests for {parts.length} selected parts.
        </p>
        <div className="mb-4 max-h-32 overflow-y-auto rounded border bg-gray-50 px-4 py-3 text-sm text-gray-700">
          {parts.map((part) => (
            <div key={part.id}>
              {part.name} ({part.reference || "N/A"})
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="w-full rounded border px-4 py-2"
            aria-label="Quantity for each selected part"
          />
          {hasInvalidQuantity && (
            <p className="text-sm text-red-600">
              Quantity must be greater than 0
            </p>
          )}
          <PrioritySelector value={priority} onChange={setPriority} />
          <textarea
            placeholder="Reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="min-h-28 w-full rounded border px-4 py-2"
          />
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="rounded border px-4 py-2">
            Cancel
          </button>
          <button
            onClick={() => onSave({ quantity, reason, priority })}
            disabled={
              parts.length === 0 || hasInvalidQuantity || !reason.trim()
            }
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-60"
          >
            Create Purchases
          </button>
        </div>
      </div>
    </div>
  )
}
