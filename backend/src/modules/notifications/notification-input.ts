import { Repository } from "typeorm"
import { Notification } from "./notification.entity"

export type CreateNotificationInput = Pick<Notification, "title" | "message" | "type" | "targetPage"> &
  Partial<Pick<Notification, "targetSection" | "targetId" | "isActionable">>

export function notificationEntities(
  repository: Repository<Notification>, userIds: number[], input: CreateNotificationInput
): Notification[] {
  return [...new Set(userIds)].map(recipientUserId => repository.create({
    recipientUserId,
    title: input.title,
    message: input.message,
    type: input.type,
    targetPage: input.targetPage,
    targetSection: input.targetSection || null,
    targetId: input.targetId || null,
    isActionable: input.isActionable || false,
  }))
}
