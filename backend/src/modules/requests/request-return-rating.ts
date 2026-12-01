import type { Repository } from "typeorm"
import type { AuthenticatedUser } from "../../common/authenticated-request"
import type { Collaborator } from "../collaborators/collaborator.entity"
import type { RatingHistory } from "../collaborators/rating-history.entity"
import type { SettingsService } from "../settings/settings.service"
import { type PartRequest, RequestType } from "./part-request.entity"

type RatingRepositories = {
  collaborators: Repository<Collaborator>
  history: Repository<RatingHistory>
}

// The caller supplies the repositories and settings reader from its inventory transaction.
export async function applyReturnRatingRule(
  request: PartRequest,
  user: AuthenticatedUser,
  settings: Pick<SettingsService, "getRatingRules">,
  repositories: RatingRepositories
) {
  const hasDamage = (request.confirmedDamagedQuantity || 0) > 0
  const isLate =
    request.requestType === RequestType.Borrow &&
    Boolean(request.dueDate && request.returnDeclaredAt) &&
    request.returnDeclaredAt!.getTime() >
      new Date(`${request.dueDate}T23:59:59.999`).getTime()

  if (!hasDamage && !isLate) {
    return
  }

  const ratingRules = await settings.getRatingRules()
  const damagedPenalty =
    (request.confirmedDamagedQuantity || 0) *
    ratingRules.damagedItemPenaltyStars
  const latePenalty = isLate ? ratingRules.lateReturnPenaltyStars : 0
  const totalPenalty = damagedPenalty + latePenalty
  const penalty = -totalPenalty
  const reason =
    hasDamage && isLate
      ? `Damaged and late return: -${totalPenalty}`
      : hasDamage
        ? `Damaged return: -${damagedPenalty}`
        : `Late return: -${latePenalty}`

  await adjustCollaboratorRating(
    repositories,
    request.collaborator,
    penalty,
    reason,
    user.email,
    request.id
  )
}

export async function adjustCollaboratorRating(
  repositories: RatingRepositories,
  collaborator: Collaborator | undefined,
  delta: number,
  reason: string,
  changedBy: string,
  requestId?: number
) {
  if (!collaborator) {
    return
  }

  if (requestId) {
    const existingHistory = await repositories.history.findOne({
      where: { requestId },
    })
    if (existingHistory) {
      return
    }
  }

  const previousRating = collaborator.rating || 5
  const nextRating = Math.max(1, Math.min(5, previousRating + delta))

  if (nextRating === previousRating && !requestId) {
    return
  }

  if (nextRating !== previousRating) {
    collaborator.rating = nextRating
    await repositories.collaborators.update(collaborator.id, { rating: nextRating })
  }

  await repositories.history.save({
    requestId: requestId || null,
    collaboratorId: collaborator.id,
    previousRating,
    newRating: nextRating,
    reason,
    changedBy,
  })
}
