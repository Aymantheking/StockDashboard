import { BadRequestException } from "@nestjs/common"
import { RequestType } from "./part-request.entity"

export type CreateRequestInput = {
  collaboratorId?: number
  partId: number
  quantity: number
  requestType: RequestType
  reason: string
  expectedReturnDate?: string
  usageDate?: string
  startDate?: string
  dueDate?: string
}

export function validateRequestInput(input: CreateRequestInput) {
  if (!Number.isInteger(input.partId)) {
    throw new BadRequestException("partId is required")
  }

  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new BadRequestException("quantity must be greater than 0")
  }

  if (!Object.values(RequestType).includes(input.requestType)) {
    throw new BadRequestException("requestType is invalid")
  }

  if (!input.reason?.trim()) {
    throw new BadRequestException("reason is required")
  }

  if (input.requestType === RequestType.Reservation && !input.usageDate) {
    throw new BadRequestException("usageDate is required for reservations")
  }

  if (input.requestType === RequestType.Reservation && isPastDate(input.usageDate)) {
    throw new BadRequestException("Date cannot be in the past")
  }

  if (input.requestType === RequestType.Borrow) {
    if (!input.startDate) {
      throw new BadRequestException("startDate is required for borrowing")
    }

    if (!input.dueDate) {
      throw new BadRequestException("dueDate is required for borrowing")
    }

    if (input.dueDate < input.startDate) {
      throw new BadRequestException("dueDate must be after or equal startDate")
    }

    if (isPastDate(input.startDate) || isPastDate(input.dueDate)) {
      throw new BadRequestException("Date cannot be in the past")
    }
  }
}

export function validateReturnQuantities(
  goodQuantity: number,
  damagedQuantity: number,
  totalQuantity: number,
  comment?: string
) {
  if (
    !Number.isInteger(Number(goodQuantity)) ||
    !Number.isInteger(Number(damagedQuantity)) ||
    goodQuantity < 0 ||
    damagedQuantity < 0
  ) {
    throw new BadRequestException("return quantities must be zero or greater")
  }

  if (goodQuantity + damagedQuantity !== totalQuantity) {
    throw new BadRequestException(
      "good and damaged quantities must equal original quantity"
    )
  }

  if (damagedQuantity > 0 && !comment?.trim()) {
    throw new BadRequestException("comment is required for damaged returns")
  }
}

function isPastDate(value?: string) {
  if (!value) {
    return false
  }

  return value < new Date().toISOString().slice(0, 10)
}

export function getExpectedReturnDate(input: CreateRequestInput) {
  if (input.requestType === RequestType.Reservation) {
    return input.usageDate
  }

  return input.dueDate
}
