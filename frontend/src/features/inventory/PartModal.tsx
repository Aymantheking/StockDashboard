import { useState } from "react"
import type { Part } from "./inventoryTypes"
import type { InventoryDivision } from "../../shared/types/organization"
import { sharedDivisionLabel } from "./inventoryWorkflow"

export function PartModal({
  part,
  stockLocations,
  inventoryCategories,
  divisions,
  canManageShared,
  onClose,
  onSave,
}: {
  part: Part
  stockLocations: string[]
  inventoryCategories: string[]
  divisions: InventoryDivision[]
  canManageShared: boolean
  onClose: () => void
  onSave: (part: Part) => string | null | void | Promise<string | null | void>
}) {
  const [form, setForm] = useState(part)
  const [assignedDivision, setAssignedDivision] = useState(
    part.id ? part.assignedDivision ?? "shared" : ""
  )
  const [imageError, setImageError] = useState("")
  const [submitError, setSubmitError] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [categoryMode, setCategoryMode] = useState(
    inventoryCategories.includes(part.category) ? part.category : "Other"
  )
  const [locationMode, setLocationMode] = useState(
    stockLocations.includes(part.location) ? part.location : "Other"
  )
  const update = (field: keyof Part, value: string | number) =>
    setForm((current) => ({ ...current, [field]: value }))
  const updateQuantity = (
    field:
      | "availableQuantity"
      | "reservedQuantity"
      | "borrowedQuantity"
      | "damagedQuantity",
    value: number
  ) => update(field, Math.max(0, Number.isFinite(value) ? value : 0))
  const categoryOptions = [...new Set([...inventoryCategories, "Other"])]
  const locationOptions = [...new Set([...stockLocations, "Other"])]
  const calculatedTotal =
    form.availableQuantity +
    form.reservedQuantity +
    form.borrowedQuantity +
    form.damagedQuantity

  function updateCategory(value: string) {
    setCategoryMode(value)
    update("category", value === "Other" ? "" : value)
  }

  function updateLocation(value: string) {
    setLocationMode(value)
    update("location", value === "Other" ? "" : value)
  }

  function updateImage(file: File | undefined) {
    setImageError("")
    if (!file) {
      return
    }
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"]
    if (!allowedTypes.includes(file.type)) {
      setImageError("Image must be a PNG, JPG, JPEG, or WEBP file.")
      return
    }
    if (file.size > 1024 * 1024) {
      setImageError("Image must be smaller than 1MB.")
      return
    }
    const reader = new FileReader()
    // TODO: replace base64 image storage with multipart upload/file storage.
    reader.onload = () => update("imageData", String(reader.result || ""))
    reader.readAsDataURL(file)
  }

  async function submit() {
    setSubmitError("")
    if (imageError || !assignedDivision) {
      return
    }

    setIsSaving(true)
    const error = await onSave({
      ...form,
      assignedDivision: assignedDivision === "shared" ? null : assignedDivision as InventoryDivision,
      quantity: form.availableQuantity,
      totalQuantity: calculatedTotal,
    })
    setIsSaving(false)

    if (error) {
      setSubmitError(error)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-lg">
        <h3 className="mb-6 text-2xl font-bold">{part.id ? "Edit Part" : "Add Part"}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Assigned Division *</span>
            <select
              required
              value={assignedDivision}
              onChange={(event) => setAssignedDivision(event.target.value)}
              className="w-full rounded border px-4 py-2"
            >
              <option value="" disabled>Select assigned division</option>
              <option value="shared" disabled={!canManageShared}>{sharedDivisionLabel}{!canManageShared ? " — Admin only" : ""}</option>
              {divisions.map(division => <option key={division}>{division}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Part name</span>
            <input
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              className="w-full rounded border px-4 py-2"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Manufacturer</span>
            <input
              value={form.manufacturer}
              onChange={(event) => update("manufacturer", event.target.value)}
              className="w-full rounded border px-4 py-2"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Reference</span>
            <input
              value={form.reference}
              onChange={(event) => update("reference", event.target.value)}
              className="w-full rounded border px-4 py-2"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Category</span>
            <select
              value={categoryMode}
              onChange={(event) => updateCategory(event.target.value)}
              className="w-full rounded border px-4 py-2"
            >
              {categoryOptions.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          {categoryMode === "Other" && (
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-gray-700">Custom category</span>
              <input
                value={form.category}
                onChange={(event) => update("category", event.target.value)}
                className="w-full rounded border px-4 py-2"
              />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Location</span>
            <select
              value={locationMode}
              onChange={(event) => updateLocation(event.target.value)}
              className="w-full rounded border px-4 py-2"
            >
              {locationOptions.map((location) => (
                <option key={location}>{location}</option>
              ))}
            </select>
          </label>
          {locationMode === "Other" && (
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-gray-700">Custom location</span>
              <input
                value={form.location}
                onChange={(event) => update("location", event.target.value)}
                className="w-full rounded border px-4 py-2"
              />
            </label>
          )}
          <div className="sm:col-span-2">
            <h4 className="mb-2 font-semibold">Stock quantities</h4>
            <p className="mb-3 text-sm text-gray-500">
              Total stock is calculated automatically from available + reserved + borrowed + damaged.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                ["availableQuantity", "Available quantity"],
                ["reservedQuantity", "Reserved quantity"],
                ["borrowedQuantity", "Borrowed quantity"],
                ["damagedQuantity", "Damaged quantity"],
              ].map(([field, label]) => (
                <label key={field} className="block">
                  <span className="mb-1 block text-sm font-semibold text-gray-700">{label}</span>
                  <input
                    type="number"
                    min={0}
                    value={form[field as keyof Part] as number}
                    onChange={(event) =>
                      updateQuantity(
                        field as
                          | "availableQuantity"
                          | "reservedQuantity"
                          | "borrowedQuantity"
                          | "damagedQuantity",
                        Number(event.target.value)
                      )
                    }
                    className="w-full rounded border px-4 py-2"
                  />
                </label>
              ))}
            </div>
            <p className="mt-3 rounded bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-700">
              Calculated total: {calculatedTotal}
            </p>
          </div>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Description</span>
            <textarea
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              className="min-h-24 w-full rounded border px-4 py-2"
            />
          </label>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-semibold text-gray-700">Part image</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp"
              onChange={(event) => updateImage(event.target.files?.[0])}
              className="w-full rounded border px-4 py-2"
            />
            {imageError && <p className="mt-2 text-sm text-red-600">{imageError}</p>}
            {form.imageData && (
              <img
                src={form.imageData}
                alt={`${form.name || "Part"} preview`}
                className="mt-3 max-h-48 rounded border object-contain"
              />
            )}
          </div>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-semibold text-gray-700">Stock allocation note</span>
            <textarea
              value={form.stockAllocationNote}
              onChange={(event) => update("stockAllocationNote", event.target.value)}
              className="w-full rounded border px-4 py-2"
            />
          </label>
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
            disabled={!form.name.trim() || !form.category.trim() || !assignedDivision || Boolean(imageError) || isSaving}
            className="rounded bg-yellow-400 px-4 py-2 font-semibold disabled:opacity-50"
          >
            {isSaving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  )
}
