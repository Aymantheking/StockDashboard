import type { AuthSession } from "../features/auth/authSession"
import { useState } from "react"
import type { Part } from "../features/inventory/inventoryTypes"
import type { Reservation } from "../features/reservations/reservationsTypes"
import type { Collaborator } from "../features/collaborators/collaboratorsTypes"
import { inventoryApi } from "../services/api/inventoryApi"
import { collaboratorApi } from "../services/api/collaboratorApi"
import { reservationApi } from "../services/api/reservationApi"


function normalizePart(part: Part): Part {
  const legacyQuantity = Number(part.quantity ?? 0)
  const availableQuantity = Number(part.availableQuantity ?? legacyQuantity)
  const reservedQuantity = Number(part.reservedQuantity ?? 0)
  const borrowedQuantity = Number(part.borrowedQuantity ?? 0)
  const damagedQuantity = Number(part.damagedQuantity ?? 0)
  const totalQuantity = Number(
    part.totalQuantity ??
    availableQuantity + reservedQuantity + borrowedQuantity + damagedQuantity
  )

  return {
    ...part,
    quantity: availableQuantity,
    totalQuantity,
    availableQuantity,
    reservedQuantity,
    borrowedQuantity,
    damagedQuantity,
    manufacturer: part.manufacturer || "",
    location: part.location || "",
    description: part.description || "",
    stockAllocationNote: part.stockAllocationNote || "",
    imageData: part.imageData || "",
    status: part.status || "",
  }
}

export function useStockData(requestSession: AuthSession) {
  const [parts, setParts] = useState<Part[]>([])
  const [isLoadingParts, setIsLoadingParts] = useState(true)
  const [partsError, setPartsError] = useState<string | null>(null)
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [isLoadingReservations, setIsLoadingReservations] = useState(true)
  const [reservationsError, setReservationsError] = useState<string | null>(
    null
  )
  const [collaborators, setCollaborators] = useState<Collaborator[]>([])
  const [isLoadingCollaborators, setIsLoadingCollaborators] = useState(true)
  const [collaboratorsError, setCollaboratorsError] = useState<string | null>(
    null
  )

  async function loadParts() {
    const isCurrent = requestSession.checkpoint()
    if (!isCurrent()) return
    try {
      setIsLoadingParts(true)
      setPartsError(null)

      const data = await inventoryApi.list()
      setParts(data.map(normalizePart))
    } catch {
      if (!isCurrent()) return
      setPartsError("Failed to load parts from backend")
    } finally {
      if (isCurrent()) setIsLoadingParts(false)
    }
  }

  async function loadCollaborators() {
    const isCurrent = requestSession.checkpoint()
    if (!isCurrent()) return
    try {
      setIsLoadingCollaborators(true)
      setCollaboratorsError(null)

      setCollaborators(await collaboratorApi.list())
    } catch {
      if (!isCurrent()) return
      setCollaboratorsError("Failed to load collaborators from backend")
    } finally {
      if (isCurrent()) setIsLoadingCollaborators(false)
    }
  }

  async function loadReservations() {
    const isCurrent = requestSession.checkpoint()
    if (!isCurrent()) return
    try {
      setIsLoadingReservations(true)
      setReservationsError(null)

      setReservations(await reservationApi.list())
    } catch {
      if (!isCurrent()) return
      setReservationsError("Failed to load reservations from backend")
    } finally {
      if (isCurrent()) setIsLoadingReservations(false)
    }
  }

  return {
    parts,
    isLoadingParts,
    partsError,
    setPartsError,
    collaborators,
    isLoadingCollaborators,
    collaboratorsError,
    setCollaboratorsError,
    reservations,
    isLoadingReservations,
    reservationsError,
    setReservationsError,
    loadParts,
    loadCollaborators,
    loadReservations,
  }
}
