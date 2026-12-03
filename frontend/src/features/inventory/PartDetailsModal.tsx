import { StatusBadge } from "../../shared/components/StatusBadge"
import type { Part } from "./inventoryTypes"
import { sharedDivisionLabel } from "./inventoryWorkflow"

export function PartDetailsModal({
  part,
  status,
  onClose,
}: {
  part: Part
  status: string
  onClose: () => void
}) {
  const calculatedTotal =
    part.availableQuantity +
    part.reservedQuantity +
    part.borrowedQuantity +
    part.damagedQuantity
  const rows = [
    ["Category", part.category || "N/A"],
    ["Assigned Division", part.assignedDivision ?? sharedDivisionLabel],
    ["Reference", part.reference || "N/A"],
    ["Manufacturer", part.manufacturer || "N/A"],
    ["Calculated total", calculatedTotal],
    ["Available quantity", part.availableQuantity],
    ["Reserved quantity", part.reservedQuantity],
    ["Borrowed quantity", part.borrowedQuantity],
    ["Damaged quantity", part.damagedQuantity],
    ["Location", part.location || "N/A"],
    ["Created at", part.createdAt ? new Date(part.createdAt).toLocaleString() : "N/A"],
    ["Updated at", part.updatedAt ? new Date(part.updatedAt).toLocaleString() : "N/A"],
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-lg">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-2xl font-bold">{part.name}</h3>
            <div className="mt-2">
              <StatusBadge status={status} />
            </div>
          </div>
        </div>
        {part.imageData && (
          <img
            src={part.imageData}
            alt={part.name}
            className="mb-6 max-h-64 w-full rounded border object-contain"
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="rounded border border-gray-100 bg-gray-50 p-3">
              <p className="text-xs font-semibold uppercase text-gray-500">{label}</p>
              <p className="mt-1 font-medium">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded border border-gray-100 bg-gray-50 p-3">
          <p className="text-xs font-semibold uppercase text-gray-500">Description</p>
          <p className="mt-1 whitespace-pre-wrap">{part.description || "N/A"}</p>
        </div>
        <div className="mt-6 flex justify-end">
          <button onClick={onClose} className="rounded border px-4 py-2">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
