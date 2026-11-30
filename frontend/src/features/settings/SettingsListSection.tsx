import { useState } from "react"
import { ConfirmModal as BulkConfirmModal } from "../../shared/components/ConfirmModal"

export function SettingsListSection({
  title,
  values,
  onChange,
  onSave,
  addLabel,
}: {
  title: string
  values: string[]
  onChange: (values: string[]) => void
  onSave: () => void
  addLabel: string
}) {
  const cleanedValues = values
    .map((value) => value.trim())
    .filter(Boolean)
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null)
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [newValue, setNewValue] = useState("")
  const [addError, setAddError] = useState("")

  const itemLabel = title === "Stock Locations" ? "Stock Location" : "Category"
  const hasDuplicates =
    new Set(cleanedValues.map((value) => value.toLowerCase())).size !==
    cleanedValues.length

  function removeValue(index: number) {
    onChange(cleanedValues.filter((_, itemIndex) => itemIndex !== index))
  }

  function addValue() {
    const trimmedValue = newValue.trim()
    if (!trimmedValue) {
      setAddError(`${itemLabel} name is required.`)
      return
    }
    if (
      cleanedValues.some(
        (value) => value.toLowerCase() === trimmedValue.toLowerCase()
      )
    ) {
      setAddError(`${itemLabel} already exists.`)
      return
    }

    onChange([...cleanedValues, trimmedValue])
    setNewValue("")
    setAddError("")
    setIsAddOpen(false)
  }

  return (
    <div className="mb-8 rounded-lg bg-white p-6 shadow">
      <h3 className="mb-4 text-xl font-bold">{title}</h3>
      <div className="flex flex-wrap gap-2">
        {cleanedValues.length > 0 ? (
          cleanedValues.map((value, index) => (
            <span
              key={`${title}-${value}`}
              className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-sm font-medium text-gray-700"
            >
              {value}
              <button
                type="button"
                onClick={() => setDeletingIndex(index)}
                title={`Delete ${value}`}
                aria-label={`Delete ${value}`}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-gray-500 hover:bg-red-100 hover:text-red-700"
              >
                x
              </button>
            </span>
          ))
        ) : (
          <p className="text-sm text-gray-500">No {title.toLowerCase()} configured.</p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          onClick={() => {
            setNewValue("")
            setAddError("")
            setIsAddOpen(true)
          }}
          className="rounded border px-4 py-2"
        >
          {addLabel}
        </button>
        <button
          onClick={onSave}
          disabled={cleanedValues.length === 0 || hasDuplicates}
          className="w-fit rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-60"
        >
          Save {title}
        </button>
      </div>
      {hasDuplicates && (
        <p className="mt-2 text-sm text-red-600">
          Duplicate {title.toLowerCase()} are not allowed.
        </p>
      )}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl">
            <h3 className="mb-4 text-xl font-bold">Add {itemLabel}</h3>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-gray-700">
                {itemLabel} name
              </span>
              <input
                value={newValue}
                onChange={(event) => {
                  setNewValue(event.target.value)
                  setAddError("")
                }}
                className="w-full rounded border px-4 py-2"
                autoFocus
              />
            </label>
            {addError && <p className="mt-2 text-sm text-red-600">{addError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => {
                  setIsAddOpen(false)
                  setNewValue("")
                  setAddError("")
                }}
                className="rounded border px-4 py-2"
              >
                Cancel
              </button>
              <button
                onClick={addValue}
                className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
      {deletingIndex !== null && (
        <BulkConfirmModal
          title={`Delete ${cleanedValues[deletingIndex]}?`}
          message={`Delete ${cleanedValues[deletingIndex]} from ${title}?`}
          confirmLabel="Delete"
          onClose={() => setDeletingIndex(null)}
          onConfirm={() => {
            removeValue(deletingIndex)
            setDeletingIndex(null)
          }}
        />
      )}
    </div>
  )
}
