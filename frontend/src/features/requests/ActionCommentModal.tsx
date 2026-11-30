import { useState } from "react"

export function ActionCommentModal({
  title,
  message,
  confirmLabel,
  isCommentRequired = false,
  tone,
  onClose,
  onConfirm,
}: {
  title: string
  message: string
  confirmLabel: string
  isCommentRequired?: boolean
  tone?: "yellow" | "green" | "red"
  onClose: () => void
  onConfirm: (comment: string) => void | Promise<void>
}) {
  const [comment, setComment] = useState("")
  const normalizedLabel = confirmLabel.toLowerCase()
  const effectiveTone =
    tone ||
    (normalizedLabel.includes("reject") || normalizedLabel.includes("damage")
      ? "red"
      : normalizedLabel.includes("return")
        ? "green"
        : "yellow")
  const toneClasses = {
    yellow: "bg-yellow-400 text-black hover:bg-yellow-500",
    green: "bg-green-600 text-white hover:bg-green-700",
    red: "bg-red-600 text-white hover:bg-red-700",
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-[450px]">
        <h3 className="text-xl font-bold mb-2">{title}</h3>
        <p className="text-gray-600 mb-6">{message}</p>

        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Add a comment..."
          className="w-full border rounded px-4 py-2 mb-6 h-24 resize-none"
        />

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onConfirm(comment)
              onClose()
            }}
            disabled={isCommentRequired && !comment.trim()}
            className={`px-4 py-2 rounded font-semibold disabled:opacity-50 disabled:cursor-not-allowed ${toneClasses[effectiveTone]}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
