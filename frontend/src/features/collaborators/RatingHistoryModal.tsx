import { useEffect, useState } from "react"
import { Pagination } from "../../shared/components/Pagination"
import { getPageItems } from "../../shared/hooks/usePagination"
import type { Collaborator, RatingHistoryItem } from "./collaboratorsTypes"
import { collaboratorApi } from "../../services/api/collaboratorApi"

export function RatingHistoryModal({
  collaborator,
  reloadCollaborators,
  onClose,
}: {
  collaborator: Collaborator
  reloadCollaborators: () => Promise<void>
  onClose: () => void
}) {
  const [history, setHistory] = useState<RatingHistoryItem[]>([])
  const [rating, setRating] = useState(collaborator.rating || 5)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [page, setPage] = useState(1)
  const paginatedHistory = getPageItems(history, page)

  useEffect(() => {
    async function loadHistory() {
      try {
        setHistory(await collaboratorApi.ratingHistory(collaborator.id))
      } catch {
        setError("Failed to load rating history")
      }
    }

    loadHistory()
  }, [collaborator.id])

  async function saveRating() {
    try {
      setError("")
      await collaboratorApi.adjustRating(
        collaborator.id,
        rating,
        reason || "Manual rating adjustment"
      )

      await reloadCollaborators()
      onClose()
    } catch {
      setError("Failed to update rating")
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
        <h3 className="text-2xl font-bold">Rating History</h3>
        <p className="mt-1 text-gray-600">{collaborator.name}</p>

        {error && (
          <div className="mt-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-[120px_1fr_auto]">
          <input
            type="number"
            min={1}
            max={5}
            step={0.5}
            value={rating}
            onChange={(event) => setRating(Number(event.target.value))}
            className="rounded border px-4 py-2"
          />
          <input
            placeholder="Reason for adjustment"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="rounded border px-4 py-2"
          />
          <button
            onClick={saveRating}
            disabled={rating < 1 || rating > 5}
            className="rounded bg-yellow-400 px-4 py-2 font-semibold text-black disabled:opacity-60"
          >
            Save
          </button>
        </div>

        <div className="mt-6 max-h-72 overflow-y-auto">
          {paginatedHistory.items.map((item) => (
            <div key={item.id} className="border-b py-3">
              <p className="font-semibold">
                {item.previousRating} → {item.newRating}
              </p>
              <p className="text-sm text-gray-600">{item.reason}</p>
              <p className="text-xs text-gray-500">
                {item.changedBy} - {new Date(item.createdAt).toLocaleString()}
              </p>
            </div>
          ))}
          {history.length === 0 && (
            <p className="py-6 text-center text-gray-500">
              No rating history yet.
            </p>
          )}
          <Pagination
            page={paginatedHistory.page}
            totalPages={paginatedHistory.totalPages}
            start={paginatedHistory.start}
            end={paginatedHistory.end}
            total={paginatedHistory.total}
            onPageChange={setPage}
          />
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
