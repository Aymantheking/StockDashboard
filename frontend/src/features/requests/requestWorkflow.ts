import type {
  MissingItemRequest,
  PartRequest,
  RequestDetailsItem,
  RequestStatus,
} from "./requestsTypes"

export type MissingItemRequestInput = {
  partId?: number | null
  itemName: string
  category: string
  manufacturer: string
  reference: string
  quantityNeeded: number
  reason: string
  neededDate: string
}

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof (error as { response?: unknown }).response === "object" &&
    (error as { response?: unknown }).response !== null
  ) {
    const data = (
      error as {
        response?: { data?: { message?: string | string[]; error?: string } }
      }
    ).response?.data
    if (Array.isArray(data?.message)) {
      return data.message.join(", ")
    }
    if (data?.message) {
      return data.message
    }
    if (data?.error) {
      return data.error
    }
  }

  return fallback
}

export function getRequestStartDate(request: PartRequest) {
  return request.requestType === "Reservation"
    ? request.usageDate || request.expectedReturnDate
    : request.startDate || "-"
}

export function getRequestDueDate(request: PartRequest) {
  return request.requestType === "Reservation"
    ? request.usageDate || request.expectedReturnDate
    : request.dueDate || request.expectedReturnDate
}

export function sortWorkflowRequests<
  T extends { id: number; status: RequestStatus; createdAt?: string },
>(requests: T[]) {
  const statusRank = (status: RequestStatus) =>
    status === "Pending" ? 0 : status === "Return Pending" ? 1 : 2

  return [...requests].sort((a, b) => {
    const rankDifference = statusRank(a.status) - statusRank(b.status)
    if (rankDifference !== 0) {
      return rankDifference
    }

    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : a.id
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : b.id

    return a.status === "Pending" ? aTime - bTime : bTime - aTime
  })
}

export function hasReturnReport(request: PartRequest) {
  return Boolean(
    request.returnDeclaredAt ||
    request.returnConfirmedAt ||
    request.status === "Return Pending" ||
    request.status === "Returned" ||
    request.status === "Damaged"
  )
}

export function isMissingItemRequest(
  request: RequestDetailsItem
): request is MissingItemRequest {
  return "itemName" in request
}

export function getActionCommentConfig(
  action: "approve" | "reject" | "return" | "mark-damaged"
): {
  title: string
  message: string
  confirmLabel: string
  isCommentRequired: boolean
} {
  switch (action) {
    case "approve":
      return {
        title: "Approve Request",
        message: "Add approval comment (optional)",
        confirmLabel: "Approve",
        isCommentRequired: false,
      }
    case "reject":
      return {
        title: "Reject Request",
        message: "Please provide a reason for rejection",
        confirmLabel: "Reject",
        isCommentRequired: true,
      }
    case "return":
      return {
        title: "Mark as Returned",
        message: "Add return notes (optional)",
        confirmLabel: "Mark Returned",
        isCommentRequired: false,
      }
    case "mark-damaged":
      return {
        title: "Mark as Damaged",
        message: "Add damage notes (optional)",
        confirmLabel: "Mark Damaged",
        isCommentRequired: false,
      }
    default:
      return {
        title: "Confirm Action",
        message: "Add a comment",
        confirmLabel: "Confirm",
        isCommentRequired: false,
      }
  }
}
