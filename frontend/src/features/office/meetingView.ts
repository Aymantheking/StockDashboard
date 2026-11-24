export type MeetingRoom = {
  id:string; name:string; capacity:number; description:string; active:boolean
  opensAt:string; closesAt:string; features:string[]; version:number
}
export type MeetingRequest = {
  id:number; roomId:string; roomName:string; requesterName:string; employeeId:number
  title:string; description:string; participants:number; date:string; startTime:string; endTime:string
  startAt:string; endAt:string; status:'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'
  decisionComment:string; durationMinutes:number; canDecide:boolean; canCancel:boolean; canModify:boolean; own:boolean
  conflicts:{id?:number;title?:string;startTime:string;endTime:string}[]; unavailableReason:string|null
  createdAt:string; updatedAt:string
}
export type MeetingSlot = {startTime:string;endTime:string;status:'AVAILABLE'|'APPROVED'|'BLOCKED';pending:boolean}
export type MeetingAvailability = {
  date:string;room:MeetingRoom;slots:MeetingSlot[];timeZone:string
  approved:Partial<MeetingRequest>[];pending:MeetingRequest[]
  blocks:{id?:number;startTime:string;endTime:string;reason?:string}[]
}
export type MeetingDraft = {roomId:string;date:string;startTime:string;endTime:string;title:string;description:string;participants:number}
export function timeLabel(minutes:number) { return `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}` }
export function selectMeetingSlots(slots:MeetingSlot[],index:number,selection:[number,number]|null):[number,number]|null {
  if(slots[index]?.status!=='AVAILABLE') return selection
  if(selection && selection[0]===selection[1] && index>selection[0] && slots.slice(selection[0],index+1).every(slot=>slot.status==='AVAILABLE')) return [selection[0],index]
  return [index,index]
}
