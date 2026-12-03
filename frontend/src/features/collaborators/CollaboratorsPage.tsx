import { divisions, collaboratorGroups } from "../../shared/types/organization"
import { EmployeeWorkspaceAdministration } from "../office/EmployeeWorkspaceAdministration"
import { officeCall, useOfficeFetch, useOfficeRevision } from "../office/officeApi"
import { Modal } from "../../shared/components/Modal"
import { WorkspaceProfile } from "../office/WorkspacePanel"
import type { ApiFetch } from "../../shared/api/apiClient"
import { useEffect, useState } from "react"
import { BriefcaseBusiness, Eye, Pencil, Trash2 } from "lucide-react"
import { BulkActionBar as BulkToolbar } from "../../shared/components/BulkActionBar"
import { ConfirmModal as BulkConfirmModal } from "../../shared/components/ConfirmModal"
import { FilterPanel } from "../../shared/components/FilterPanel"
import { IconButton } from "../../shared/components/IconButton"
import { Pagination } from "../../shared/components/Pagination"
import { SelectionCell, SelectionHeader } from "../../shared/components/TableSelection"
import {
  applyFilterConditions,
  type FilterCondition,
  type FilterField,
  type FilterMatchMode,
} from "../../shared/hooks/useFilters"
import { usePageSelection } from "../../shared/hooks/usePageSelection"
import { getPageItems } from "../../shared/hooks/usePagination"
import type { AuthUser } from "../auth/authTypes"
import type { PartRequest } from "../requests/requestsTypes"
import type { Collaborator } from "./collaboratorsTypes"
import { collaboratorApi } from "../../services/api/collaboratorApi"
import { StarRating } from "./StarRating"
import { RatingHistoryModal } from "./RatingHistoryModal"
import { CollaboratorModal } from "./CollaboratorModal"

export function CollaboratorsPage({
  collaborators,
  isLoadingCollaborators,
  collaboratorsError,
  partRequests,
  users,
  reloadCollaborators,
  reloadAnalytics,
  setCollaboratorsError,
  canManageCollaborators,
  currentUser,
  apiFetch,
  onNavigate,
}: {
  collaborators: Collaborator[]
  isLoadingCollaborators: boolean
  collaboratorsError: string | null
  partRequests: PartRequest[]
  users: AuthUser[]
  reloadCollaborators: () => Promise<void>
  reloadAnalytics: () => Promise<void>
  setCollaboratorsError: React.Dispatch<React.SetStateAction<string | null>>
  canManageCollaborators: boolean
  currentUser: AuthUser
  apiFetch: ApiFetch
  onNavigate: (page: string) => void
}) {
  const workspaceApi = useOfficeFetch(apiFetch), workspaceRevision = useOfficeRevision()
  const [workspaceEmployeeIds, setWorkspaceEmployeeIds] = useState<number[]>([])
  useEffect(() => {
    let active = true
    officeCall(workspaceApi.current, "employees").then((items: { id: number }[]) => {
      if (active) setWorkspaceEmployeeIds(items.map(item => item.id))
    }).catch(() => { if (active) setWorkspaceEmployeeIds([]) })
    return () => { active = false }
  }, [workspaceApi, workspaceRevision, currentUser.id])
  const [workspaceEmployee, setWorkspaceEmployee] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const [advancedFilters, setAdvancedFilters] = useState<FilterCondition[]>([])
  const [advancedMatchMode, setAdvancedMatchMode] =
    useState<FilterMatchMode>("all")
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingCollaborator, setEditingCollaborator] =
    useState<Collaborator | null>(null)
  const [deletingCollaborator, setDeletingCollaborator] =
    useState<Collaborator | null>(null)
  const [ratingHistoryCollaborator, setRatingHistoryCollaborator] =
    useState<Collaborator | null>(null)
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false)
  const [page, setPage] = useState(1)

  const collaboratorFilterFields: FilterField<Collaborator>[] = [
    { key: "name", label: "Name", type: "text", getValue: (item) => item.name },
    { key: "email", label: "Email", type: "text", getValue: (item) => item.email },
    { key: "division", label: "Division", type: "select", options: divisions, getValue: (item) => item.division },
    { key: "group", label: "Group", type: "select", options: collaboratorGroups, getValue: (item) => item.group },
    { key: "role", label: "Role", type: "select", options: ["Admin", "Inventory Manager", "Collaborator", "Viewer"], getValue: (item) => item.role },
    { key: "rating", label: "Rating", type: "number", getValue: (item) => item.rating },
  ]
  const filteredCollaborators = applyFilterConditions(
    collaborators.filter((collaborator) => {
      const normalizedSearch = search.toLowerCase()
      return (
        collaborator.name.toLowerCase().includes(normalizedSearch) ||
        collaborator.email.toLowerCase().includes(normalizedSearch)
      )
    }),
    collaboratorFilterFields,
    advancedFilters,
    advancedMatchMode
  )
  const paginatedCollaborators = getPageItems(filteredCollaborators, page)
  const collaboratorSelection = usePageSelection(
    paginatedCollaborators.items,
    page
  )

  async function handleDelete(id: number) {
    try {
      setCollaboratorsError(null)

      await collaboratorApi.remove(id)

      await reloadCollaborators()
      await reloadAnalytics()
    } catch {
      setCollaboratorsError("Failed to delete collaborator")
    }
  }

  async function handleSave(collaborator: Collaborator) {
    const { id, ...collaboratorPayload } = collaborator

    try {
      setCollaboratorsError(null)

      if (editingCollaborator) {
        await collaboratorApi.update(id, collaboratorPayload)
      } else {
        await collaboratorApi.create(collaboratorPayload)
      }

      await reloadCollaborators()
      await reloadAnalytics()
      setIsModalOpen(false)
      setEditingCollaborator(null)
    } catch {
      setCollaboratorsError(
        editingCollaborator
          ? "Failed to update collaborator"
          : "Failed to create collaborator"
      )
    }
  }

  async function handleBulkDeleteCollaborators() {
    try {
      setCollaboratorsError(null)
      await Promise.all(
        [...collaboratorSelection.selectedIds].map((id) =>
          collaboratorApi.remove(id)
        )
      )
      await reloadCollaborators()
      await reloadAnalytics()
      collaboratorSelection.clear()
      setIsBulkDeleteOpen(false)
    } catch {
      setCollaboratorsError("Failed to delete selected collaborators")
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <h2 className="text-3xl font-bold">Collaborators</h2>

        {canManageCollaborators && (
          <button
            onClick={() => setIsModalOpen(true)}
            className="bg-yellow-400 text-black font-semibold px-4 py-2 rounded"
          >
            + Add Collaborator
          </button>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 overflow-x-auto">
        {isLoadingCollaborators && (
          <div className="mb-6 rounded border border-gray-200 bg-gray-50 px-4 py-3 text-gray-600">
            Loading collaborators...
          </div>
        )}

        {collaboratorsError && (
          <div className="mb-6 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            {collaboratorsError}
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="text"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              className="min-w-0 flex-1 rounded border border-gray-300 px-4 py-2 sm:w-[300px] sm:flex-none"
            />
            <FilterPanel
              fields={collaboratorFilterFields}
              conditions={advancedFilters}
              matchMode={advancedMatchMode}
              onApply={(conditions, mode) => {
                setAdvancedFilters(conditions)
                setAdvancedMatchMode(mode)
                setPage(1)
              }}
            />
          </div>

        </div>
        <BulkToolbar count={collaboratorSelection.selectedCount}>
          {canManageCollaborators && (
            <button
              onClick={() => setIsBulkDeleteOpen(true)}
              className="rounded bg-red-600 px-3 py-2 text-sm font-semibold text-white"
            >
              Delete selected
            </button>
          )}
        </BulkToolbar>

        <table className="w-full min-w-[1020px]">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <SelectionHeader
                checked={collaboratorSelection.allSelected}
                onChange={collaboratorSelection.toggleAll}
              />
              <th className="text-left py-3 px-2">Name</th>
              <th className="text-left py-3 px-2">Email</th>
              <th className="text-left py-3 px-2">Division</th>
              <th className="text-left py-3 px-2">Group</th>
              <th className="text-left py-3 px-2">Role</th>
              <th className="text-left py-3 px-2">Manager</th>
              <th className="text-left py-3 px-2">Rating</th>
              <th className="text-left py-3 px-2">Active Requests</th>
              <th className="text-left py-3 px-2">Borrowed Items</th>
              {(canManageCollaborators ||
                currentUser.role === "Inventory Manager") && (
                  <th className="text-left py-3 px-2">Actions</th>
                )}
            </tr>
          </thead>

          <tbody>
            {paginatedCollaborators.items.map((collaborator) => {
              const activeRequests = partRequests.filter(
                (request) =>
                  request.collaboratorId === collaborator.id &&
                  request.status !== "Returned" &&
                  request.status !== "Rejected" &&
                  request.status !== "Cancelled"
              ).length
              const borrowedItems = partRequests.filter(
                (request) =>
                  request.collaboratorId === collaborator.id &&
                  request.status === "Borrowed"
              ).length
              const assignedManager = users.find(
                (user) =>
                  user.role === "Inventory Manager" &&
                  user.managedDivision === collaborator.division
              )
              const managerName =
                assignedManager?.name ||
                (currentUser.role === "Inventory Manager" &&
                  currentUser.managedDivision === collaborator.division
                  ? currentUser.name
                  : "-")

              return (
                <tr
                  key={collaborator.id}
                  className={`border-b border-gray-100 transition hover:bg-gray-50 ${
                    collaboratorSelection.selectedIds.has(collaborator.id)
                      ? "bg-yellow-50"
                      : ""
                  }`}
                >
                  <SelectionCell
                    checked={collaboratorSelection.selectedIds.has(
                      collaborator.id
                    )}
                    onChange={() =>
                      collaboratorSelection.toggle(collaborator.id)
                    }
                    label={`Select ${collaborator.name}`}
                  />
                  <td className="py-3 px-2 font-medium">
                    {collaborator.name}
                  </td>
                  <td className="py-3 px-2">{collaborator.email}</td>
                  <td className="py-3 px-2">{collaborator.division}</td>
                  <td className="py-3 px-2">{collaborator.group}</td>
                  <td className="py-3 px-2">{collaborator.role}</td>
                  <td className="py-3 px-2">{managerName}</td>
                  <td className="py-3 px-2">
                    <StarRating rating={collaborator.rating || 5} />
                  </td>
                  <td className="py-3 px-2">{activeRequests}</td>
                  <td className="py-3 px-2">{borrowedItems}</td>
                  {(canManageCollaborators ||
                    currentUser.role === "Inventory Manager") && (
                      <td className="py-3 px-2">
                        <div className="flex w-max flex-nowrap items-center gap-2">
                          {canManageCollaborators && (
                            <IconButton
                              icon={<Pencil className="h-4 w-4" />}
                              label="Edit collaborator"
                              onClick={() => {
                                setEditingCollaborator(collaborator)
                                setIsModalOpen(true)
                              }}
                              tone="blue"
                            />
                          )}

                          {canManageCollaborators && (
                            <IconButton
                              icon={<Trash2 className="h-4 w-4" />}
                              label="Delete collaborator"
                              onClick={() => setDeletingCollaborator(collaborator)}
                              tone="red"
                            />
                          )}

                          {workspaceEmployeeIds.includes(collaborator.id) && (
                            <IconButton
                              icon={<BriefcaseBusiness className="h-4 w-4" />}
                              label="View workspace and equipment"
                              onClick={() => setWorkspaceEmployee(collaborator.id)}
                              tone="blue"
                            />
                          )}
                          <IconButton
                            icon={<Eye className="h-4 w-4" />}
                            label="View rating history"
                            onClick={() => setRatingHistoryCollaborator(collaborator)}
                            tone="yellow"
                          />
                        </div>
                      </td>
                    )}
                </tr>
              )
            })}

            {filteredCollaborators.length === 0 && (
              <tr>
                <td
                  colSpan={
                    canManageCollaborators ||
                      currentUser.role === "Inventory Manager"
                      ? 11
                      : 10
                  }
                  className="py-8 text-center text-gray-500"
                >
                  No collaborators found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pagination
          page={paginatedCollaborators.page}
          totalPages={paginatedCollaborators.totalPages}
          start={paginatedCollaborators.start}
          end={paginatedCollaborators.end}
          total={paginatedCollaborators.total}
          onPageChange={setPage}
        />
      </div>

      {workspaceEmployee && <Modal title="Employee profile" onClose={() => setWorkspaceEmployee(null)} maxWidth="max-w-5xl"><div className="office-profile-dialog">{currentUser.role === "Admin" && <EmployeeWorkspaceAdministration employeeId={workspaceEmployee} apiFetch={apiFetch} onSaved={()=>void reloadCollaborators()} />}<WorkspaceProfile apiFetch={apiFetch} employeeId={workspaceEmployee} onNavigate={onNavigate} currentUser={currentUser} /></div></Modal>}
      {isModalOpen && (
        <CollaboratorModal
          collaborator={editingCollaborator}
          onClose={() => {
            setIsModalOpen(false)
            setEditingCollaborator(null)
          }}
          onSave={handleSave}
        />
      )}

      {ratingHistoryCollaborator && (
        <RatingHistoryModal
          collaborator={ratingHistoryCollaborator}
          reloadCollaborators={reloadCollaborators}
          onClose={() => setRatingHistoryCollaborator(null)}
        />
      )}
      {deletingCollaborator && (
        <BulkConfirmModal
          title={`Delete ${deletingCollaborator.name}?`}
          message={`Delete collaborator ${deletingCollaborator.name}?`}
          confirmLabel="Delete"
          onClose={() => setDeletingCollaborator(null)}
          onConfirm={async () => {
            await handleDelete(deletingCollaborator.id)
            setDeletingCollaborator(null)
          }}
        />
      )}
      {isBulkDeleteOpen && (
        <BulkConfirmModal
          title="Delete collaborators"
          message={`Delete ${collaboratorSelection.selectedCount} selected collaborators?`}
          confirmLabel="Delete selected"
          onClose={() => setIsBulkDeleteOpen(false)}
          onConfirm={handleBulkDeleteCollaborators}
        />
      )}
    </>
  )
}
