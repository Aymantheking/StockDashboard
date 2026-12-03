import { ForbiddenException } from "@nestjs/common"
import { Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { emailKey, uniqueEmailMatch } from "../../common/email-identity"
import { Collaborator, CollaboratorGroup, Division } from "./collaborator.entity"

/** Inventory callers supply their validated division, role policy and locked repository.
 * Office deliberately uses unique existing lookup instead of this create-if-missing policy.
 */
export async function findOrCreateInventoryEmployee(
  repository: Repository<Collaborator>, user: AuthenticatedUser, division: Division, role: string
): Promise<Collaborator> {
  const existing = await uniqueEmailMatch(repository, user.email)
  if (existing) {
    if (existing.division !== division) throw new ForbiddenException("Account and employee division differ; contact Admin")
    return existing
  }
  return repository.save(repository.create({
    name: user.name || user.email,
    email: emailKey(user.email),
    division,
    group: (user.group as CollaboratorGroup) || CollaboratorGroup.Group1,
    role,
  }))
}
