import { getTodayDate } from "../../shared/utils/formatDate"
import { useState } from "react"
import type { Part } from "./inventoryTypes"

export function PartRequestModal({
  part,
  onClose,
  onSave,
}: {
  part: Part
  onClose: () => void
  onSave: (input: {
    quantity: number
    requestType: "Reservation" | "Borrow"
    reason: string
    startDate: string
    dueDate: string
  }) => string | null | void | Promise<string | null | void>
}) {
  const today = getTodayDate()
  const [quantity, setQuantity] = useState(1)
  const [requestType, setRequestType] = useState<"Reservation" | "Borrow">("Reservation")
  const [reason, setReason] = useState("")
  const [startDate, setStartDate] = useState(today)
  const [dueDate, setDueDate] = useState(today)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  function validate() {
    const nextErrors: Record<string, string> = {}
    const normalizedQuantity = Number(quantity)

    if (!Number.isInteger(normalizedQuantity) || normalizedQuantity < 1) {
      nextErrors.quantity = "Quantity must be at least 1"
    } else if (normalizedQuantity > part.availableQuantity) {
      nextErrors.quantity = `Quantity cannot exceed available stock (${part.availableQuantity})`
    }

    if (!reason.trim()) {
      nextErrors.reason = "Reason is required"
    }

    if (requestType === "Reservation") {
      if (!startDate) {
        nextErrors.startDate = "Usage Date is required"
      } else if (startDate < today) {
        nextErrors.startDate = "Usage Date cannot be in the past"
      }
    } else {
      if (!startDate) {
        nextErrors.startDate = "Start Date is required"
      } else if (startDate < today) {
        nextErrors.startDate = "Start Date cannot be in the past"
      }
      if (!dueDate) {
        nextErrors.dueDate = "Due Date is required"
      } else if (dueDate < startDate) {
        nextErrors.dueDate = "Due Date cannot be before Start Date"
      }
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  async function submit() {
    setSubmitError("")
    if (!validate()) {
      return
    }

    const effectiveDueDate = requestType === "Reservation" ? startDate : dueDate
    setIsSubmitting(true)
    const error = await onSave({
      quantity,
      requestType,
      reason: reason.trim(),
      startDate,
      dueDate: effectiveDueDate,
    })
    setIsSubmitting(false)

    if (error) {
      setSubmitError(error)
      return
    }

    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
        <h3 className="mb-1 text-2xl font-bold">Request {part.name}</h3>
        <p className="mb-6 text-sm text-gray-500">{part.availableQuantity} available</p>
        <div className="space-y-4">
          <select
            value={requestType}
            onChange={(event) => {
              const nextType = event.target.value as "Reservation" | "Borrow"
              setRequestType(nextType)
              if (nextType === "Reservation") {
                setDueDate(startDate)
              }
            }}
            className="w-full rounded border px-4 py-2"
          >
            <option>Reservation</option>
            <option>Borrow</option>
          </select>
          <div>
            <input
              type="number"
              min={1}
              max={part.availableQuantity}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              className="w-full rounded border px-4 py-2"
            />
            {errors.quantity && <p className="mt-1 text-sm text-red-600">{errors.quantity}</p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              {requestType === "Reservation" ? "Usage Date" : "Start Date"}
            </label>
            <input
              type="date"
              min={today}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value)
                if (requestType === "Reservation") {
                  setDueDate(event.target.value)
                }
              }}
              className="w-full rounded border px-4 py-2"
            />
            {errors.startDate && <p className="mt-1 text-sm text-red-600">{errors.startDate}</p>}
          </div>
          {requestType === "Borrow" && (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Due Date</label>
              <input
                type="date"
                min={startDate || today}
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="w-full rounded border px-4 py-2"
              />
              {errors.dueDate && <p className="mt-1 text-sm text-red-600">{errors.dueDate}</p>}
            </div>
          )}
          <div>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Reason"
              className="w-full rounded border px-4 py-2"
            />
            {errors.reason && <p className="mt-1 text-sm text-red-600">{errors.reason}</p>}
          </div>
        </div>
        {submitError && (
          <div className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {submitError}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="rounded border px-4 py-2">Cancel</button>
          <button
            onClick={submit}
            disabled={isSubmitting}
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-50"
          >
            {isSubmitting ? "Submitting..." : "Submit"}
          </button>
        </div>
      </div>
    </div>
  )
}
