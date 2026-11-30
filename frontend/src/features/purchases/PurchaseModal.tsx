import { defaultInventoryCategories as partCategories } from "../settings/settingsDefaults"
import { divisions } from "../../shared/types/organization"
import { useState } from "react"
import type { Division } from "../../shared/types/organization"
import { getTodayDate, isPastDate } from "../../shared/utils/formatDate"
import type { AuthUser } from "../auth/authTypes"
import type { Supplier } from "../suppliers/suppliersTypes"
import { PrioritySelector } from "./PrioritySelector"
import type { Purchase, PurchasePriority } from "./purchasesTypes"

export function PurchaseModal({
  purchase,
  suppliers,
  currentUser,
  onClose,
  onSave,
  validationErrors = [],
}: {
  purchase: Purchase | null
  suppliers: Supplier[]
  currentUser: AuthUser
  onClose: () => void
  onSave: (purchase: Partial<Purchase>) => void
  validationErrors?: string[]
}) {
  const [form, setForm] = useState({
    itemName: purchase?.itemName || "",
    category: purchase?.category || partCategories[0],
    manufacturer: purchase?.manufacturer || "",
    reference: purchase?.reference || "",
    quantity: purchase?.quantity || 1,
    reason: purchase?.reason || "",
    priority: purchase?.priority || ("Medium" as PurchasePriority),
    division:
      purchase?.division ||
      currentUser.managedDivision ||
      currentUser.division ||
      ("Division 1" as Division),
    supplierName: purchase?.supplierName || "",
    supplierContact: withoutSupplierName(
      purchase?.supplierContact || "",
      purchase?.supplierName || ""
    ),
    unitPrice: purchase?.unitPrice || 0,
    totalPrice: purchase?.totalPrice || 0,
    expectedArrivalDate: purchase?.expectedArrivalDate || "",
    adminComment: purchase?.adminComment || "",
  })
  const isAdmin = currentUser.role === "Admin"
  const isOwner = purchase?.requestedById === currentUser.id
  const isAdminEditableStatus =
    !purchase ||
    ["Pending", "Approved", "Ordered", "In Transit"].includes(purchase.status)
  const isManagerEditableStatus =
    !purchase || (isOwner && purchase.status === "Pending")
  const canEditCoreIdentity =
    !purchase?.sourcePartId &&
    (!purchase || (isAdmin && isAdminEditableStatus))
  const canEditQuantity =
    !purchase ||
    (isAdmin && isAdminEditableStatus) ||
    (!isAdmin && isManagerEditableStatus)
  const canEditReasonPriority =
    !purchase ||
    (isAdmin && isAdminEditableStatus) ||
    (!isAdmin && isManagerEditableStatus)
  const canEditAdminFields = isAdmin && isAdminEditableStatus
  const hasInvalidQuantity = form.quantity <= 0
  const hasPastExpectedArrivalDate = isPastDate(form.expectedArrivalDate)

  function updateField(field: keyof typeof form, value: string | number) {
    const nextForm = { ...form, [field]: value }
    if (field === "quantity" || field === "unitPrice") {
      nextForm.totalPrice =
        Number(nextForm.quantity || 0) * Number(nextForm.unitPrice || 0)
    }
    setForm(nextForm)
  }

  function handleSupplierChange(supplierName: string) {
    const supplier = suppliers.find((item) => item.name === supplierName)
    setForm({
      ...form,
      supplierName,
      supplierContact: supplier
        ? [supplier.contactPerson, supplier.email, supplier.phone]
          .filter(Boolean)
          .join(" / ")
        : "",
    })
  }

  function submitPurchase() {
    if (isAdmin || !purchase) {
      onSave(form)
      return
    }

    onSave({
      quantity: form.quantity,
      reason: form.reason,
      priority: form.priority,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <h3 className="text-2xl font-bold">
          {purchase ? "Edit Purchase Request" : "New Purchase Request"}
        </h3>
        {validationErrors.length > 0 && (
          <div className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            <p className="font-semibold">
              Complete these fields before marking the purchase Received:
            </p>
            <ul className="mt-2 list-disc pl-5 text-sm">
              {validationErrors.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm font-semibold text-gray-700">Item name</span>
            <input
              value={form.itemName}
              onChange={(event) => updateField("itemName", event.target.value)}
              readOnly={!canEditCoreIdentity}
              className="w-full rounded border px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-gray-700">Category</span>
            <select
              value={form.category}
              onChange={(event) => updateField("category", event.target.value)}
              disabled={!canEditCoreIdentity}
              className="w-full rounded border px-4 py-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
            >
              {partCategories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-gray-700">
              Manufacturer
            </span>
            <input
              value={form.manufacturer}
              onChange={(event) => updateField("manufacturer", event.target.value)}
              readOnly={!canEditCoreIdentity}
              className="w-full rounded border px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-gray-700">Reference</span>
            <input
              value={form.reference}
              onChange={(event) => updateField("reference", event.target.value)}
              readOnly={!canEditCoreIdentity}
              className="w-full rounded border px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold text-gray-700">
              Quantity requested
            </span>
            <input
              type="number"
              min={1}
              value={form.quantity}
              readOnly={!canEditQuantity}
              onChange={(event) =>
                updateField("quantity", Number(event.target.value))
              }
              className="w-full rounded border px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
          </label>
          <div className="space-y-2">
            <span className="text-sm font-semibold text-gray-700">
              Criticality
            </span>
            <PrioritySelector
              value={form.priority}
              disabled={!canEditReasonPriority}
              onChange={(priority) =>
                updateField("priority", priority)
              }
            />
          </div>
          {canEditAdminFields && (
            <label className="space-y-1">
              <span className="text-sm font-semibold text-gray-700">Division</span>
              <select
                value={form.division}
                onChange={(event) =>
                  updateField("division", event.target.value as Division)
                }
                className="w-full rounded border px-4 py-2"
              >
                {divisions.map((divisionName) => (
                  <option key={divisionName}>{divisionName}</option>
                ))}
              </select>
            </label>
          )}
          {canEditAdminFields && (
            <>
              <label className="space-y-1">
                <span className="text-sm font-semibold text-gray-700">
                  Supplier
                </span>
                <select
                  value={form.supplierName}
                  onChange={(event) => handleSupplierChange(event.target.value)}
                  className="w-full rounded border px-4 py-2"
                >
                  <option value="">No supplier selected yet</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.name}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-sm font-semibold text-gray-700">
                  Supplier contact
                </span>
                <input
                  value={form.supplierContact}
                  onChange={(event) =>
                    updateField("supplierContact", event.target.value)
                  }
                  className="w-full rounded border px-4 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-semibold text-gray-700">
                  Unit price
                </span>
                <input
                  type="number"
                  min={0}
                  value={form.unitPrice}
                  onChange={(event) =>
                    updateField("unitPrice", Number(event.target.value))
                  }
                  className="w-full rounded border px-4 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-semibold text-gray-700">
                  Total price
                </span>
                <input
                  type="number"
                  min={0}
                  value={form.totalPrice}
                  onChange={(event) =>
                    updateField("totalPrice", Number(event.target.value))
                  }
                  className="w-full rounded border px-4 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sm font-semibold text-gray-700">
                  Expected arrival date
                </span>
                <input
                  type="date"
                  min={getTodayDate()}
                  value={form.expectedArrivalDate}
                  onChange={(event) =>
                    updateField("expectedArrivalDate", event.target.value)
                  }
                  className="w-full rounded border px-4 py-2"
                />
              </label>
            </>
          )}
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm font-semibold text-gray-700">
              Request reason
            </span>
            <textarea
              value={form.reason}
              onChange={(event) => updateField("reason", event.target.value)}
              readOnly={!canEditReasonPriority}
              className="min-h-24 w-full rounded border px-4 py-2 read-only:cursor-not-allowed read-only:bg-gray-100 read-only:text-gray-600"
            />
          </label>
          {canEditAdminFields && (
            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold text-gray-700">
                Admin comment
              </span>
              <textarea
                value={form.adminComment}
                onChange={(event) =>
                  updateField("adminComment", event.target.value)
                }
                className="min-h-20 w-full rounded border px-4 py-2"
              />
            </label>
          )}
        </div>

        {hasInvalidQuantity && (
          <p className="mt-3 text-sm text-red-600">
            Quantity must be greater than 0
          </p>
        )}
        {hasPastExpectedArrivalDate && (
          <p className="mt-3 text-sm text-red-600">
            Date cannot be in the past
          </p>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onClose} className="rounded border px-4 py-2">
            Cancel
          </button>
          <button
            onClick={submitPurchase}
            disabled={
              !form.itemName ||
              !form.category ||
              !form.reason ||
              hasInvalidQuantity ||
              hasPastExpectedArrivalDate
            }
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-60"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

function withoutSupplierName(contact: string, supplierName: string) {
  const normalizedContact = contact.trim()
  const normalizedName = supplierName.trim()
  if (!normalizedContact || !normalizedName) {
    return normalizedContact
  }
  return normalizedContact.replace(new RegExp(`^${normalizedName}\\s*[-:,]?\\s*`, "i"), "")
}
