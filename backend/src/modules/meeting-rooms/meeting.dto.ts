import { BadRequestException } from "@nestjs/common"
import { minutes, bookingPeriod, assertBookingWindow } from "./meeting-time"

export function object(value: unknown, fields: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Expected an object')
  const input = value as Record<string, unknown>
  if (Object.keys(input).some(key => !fields.includes(key))) throw new BadRequestException('Unexpected meeting-room field')
  return input
}
export function text(value: unknown, label: string, max: number, required = false): string {
  if (value === undefined && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new BadRequestException(`${label} must be text${required ? ' and cannot be empty' : ''}, up to ${max} characters`)
  return value.trim()
}
function integer(value: unknown, label: string, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) throw new BadRequestException(`${label} must be an integer from 1 to ${max}`)
  return value
}
const timing = ['date','startTime','endTime']
export function reservationDto(value: unknown) {
  const input = object(value, ['roomId','title','description','participants',...timing])
  return { roomId: text(input.roomId,'Room',16,true), title: text(input.title,'Title',200,true),
    description: text(input.description,'Description',4000), participants: integer(input.participants,'Participants',1000), ...bookingPeriod(input) }
}
export function roomDto(value: unknown) {
  const input = object(value, ['name','capacity','description','active','opensAt','closesAt','features','version'])
  if (typeof input.active !== 'boolean') throw new BadRequestException('active must be a boolean')
  const start = minutes(input.opensAt), end = minutes(input.closesAt, true)
  if (start >= end) throw new BadRequestException('Closing time must follow opening time')
  assertBookingWindow(input.opensAt as string, input.closesAt as string)
  if (!Array.isArray(input.features) || input.features.length > 20) throw new BadRequestException('features must be a list of up to 20 items')
  return { name:text(input.name,'Room name',100,true), capacity:integer(input.capacity,'Capacity',1000),
    description:text(input.description,'Description',4000), active:input.active, opensAt:input.opensAt as string, closesAt:input.closesAt as string,
    features:input.features.map(v => text(v,'Feature',100,true)), version:integer(input.version,'Version',2147483647) }
}
export function commentDto(value: unknown, required = false) {
  const input = object(value, ['comment'])
  return text(input.comment,'Comment',4000,required)
}
export function blockDto(value: unknown) {
  const input = object(value, [...timing,'reason'])
  return { ...bookingPeriod(input), reason:text(input.reason,'Maintenance reason',4000,true) }
}
export function modificationDto(value: unknown) {
  const input = object(value, ['roomId','title','description','participants',...timing,'comment'])
  const { comment, ...reservation } = input
  return { ...reservationDto(reservation), comment:text(comment,'Audit reason',4000,true) }
}
