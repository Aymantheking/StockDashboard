import { defaultInventoryCategories as missingItemCategories } from "../settings/settingsDefaults"
import { useState } from "react"
import { getTodayDate, isPastDate } from "../../shared/utils/formatDate"
import { type MissingItemRequestInput } from "./requestWorkflow"

export function MissingItemRequestModal({
  initialValues,
  lockIdentityFields = false,
  inventoryCategories = missingItemCategories,
  onClose,
  onSave,
}: {
  initialValues?: Partial<MissingItemRequestInput>
  lockIdentityFields?: boolean
  inventoryCategories?: readonly string[]
  onClose: () => void
  onSave: (input: MissingItemRequestInput) => string | null | void | Promise<string | null | void>
}) {
  const [form, setForm] = useState({
    partId: initialValues?.partId ?? null,
    itemName: initialValues?.itemName ?? "",
    category: initialValues?.category ?? "",
    manufacturer: initialValues?.manufacturer ?? "",
    reference: initialValues?.reference ?? "",
    quantityNeeded: initialValues?.quantityNeeded ?? 1,
    reason: initialValues?.reason ?? "",
    neededDate: initialValues?.neededDate ?? "",
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const baseCategoryOptions = [...new Set([...inventoryCategories, "Other"])]
  const categoryOptions =
    form.category && !baseCategoryOptions.includes(form.category)
      ? [form.category, ...baseCategoryOptions]
      : baseCategoryOptions

  function validate() {
    const nextErrors: Record<string, string> = {}

    if (!form.itemName.trim()) {
      nextErrors.itemName = "Item name is required"
    }
    if (!form.category) {
      nextErrors.category = "Category is required"
    }
    if (!Number.isInteger(Number(form.quantityNeeded)) || form.quantityNeeded < 1) {
      nextErrors.quantityNeeded = "Quantity must be at least 1"
    }
    if (!form.neededDate) {
      nextErrors.neededDate = "Needed date is required"
    } else if (isPastDate(form.neededDate)) {
      nextErrors.neededDate = "Needed date cannot be in the past"
    }
    if (!form.reason.trim()) {
      nextErrors.reason = "Reason is required"
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  async function submit() {
    setSubmitError("")
    if (!validate()) {
      return
    }

    setIsSubmitting(true)
    const error = await onSave({
      ...form,
      itemName: form.itemName.trim(),
      manufacturer: form.manufacturer.trim(),
      reference: form.reference.trim(),
      reason: form.reason.trim(),
    })
    setIsSubmitting(false)

    if (error) {
      setSubmitError(error)
      return
    }

    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-[500px]">
        <h3 className="text-2xl font-bold mb-6">Request Missing Item</h3>

        <div className="space-y-4 mb-6">
          <div>
            <input
              type="text"
              placeholder="Item Name"
              value={form.itemName}
              readOnly={lockIdentityFields}
              onChange={(e) => setForm({ ...form, itemName: e.target.value })}
              className="w-full border rounded px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
            {errors.itemName && <p className="mt-1 text-sm text-red-600">{errors.itemName}</p>}
          </div>

          <div>
            <select
              value={form.category}
              disabled={lockIdentityFields}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full border rounded px-4 py-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
            >
              <option value="">Select category</option>
              {categoryOptions.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {errors.category && <p className="mt-1 text-sm text-red-600">{errors.category}</p>}
          </div>

          <input
            type="text"
            placeholder="Manufacturer (optional)"
            value={form.manufacturer}
            readOnly={lockIdentityFields}
            onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
            className="w-full border rounded px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
          />

          <input
            type="text"
            placeholder="Reference (optional)"
            value={form.reference}
            readOnly={lockIdentityFields}
            onChange={(e) => setForm({ ...form, reference: e.target.value })}
            className="w-full border rounded px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
          />

          <div>
            <input
              type="number"
              min={1}
              placeholder="Quantity Needed"
              value={form.quantityNeeded}
              onChange={(e) => setForm({ ...form, quantityNeeded: Number(e.target.value) })}
              className="w-full border rounded px-4 py-2"
            />
            {errors.quantityNeeded && <p className="mt-1 text-sm text-red-600">{errors.quantityNeeded}</p>}
          </div>

          <div>
            <input
              type="date"
              min={getTodayDate()}
              value={form.neededDate}
              onChange={(e) => setForm({ ...form, neededDate: e.target.value })}
              className="w-full border rounded px-4 py-2"
            />
            {errors.neededDate && <p className="mt-1 text-sm text-red-600">{errors.neededDate}</p>}
          </div>

          <div>
            <textarea
              placeholder="Reason for request"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full border rounded px-4 py-2 h-20 resize-none"
            />
            {errors.reason && <p className="mt-1 text-sm text-red-600">{errors.reason}</p>}
          </div>
        </div>

        {submitError && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={isSubmitting}
            className="px-4 py-2 bg-yellow-400 text-black font-semibold rounded disabled:opacity-50 disabled:cursor-not-allowed hover:bg-yellow-500"
          >
            {isSubmitting ? "Submitting..." : "Submit Request"}
          </button>
        </div>
      </div>
    </div>
  )
}
