import type { Workspace, MeetingRoom } from './officeTypes'
import type { Assignment } from './workspaceView'
import type { MeetingAvailability } from './meetingView'

export type WorkspaceOccupancy = { occupied:boolean; occupants:(Assignment & {employeeName:string})[]; occupiedDates:string[]; periodDays:number }
export type Availability = Record<string,WorkspaceOccupancy>
export type MapStatus = 'available'|'occupied'|'partial'|'blocked'|'unknown'
export type MapFilter = 'all'|'available'|'occupied'|'meeting'|'office'|'workstation'
export const statusLabels:Record<MapStatus,string>={available:'Available',occupied:'Occupied',partial:'Part-week occupancy',blocked:'Unavailable',unknown:'Checking availability'}
export function workspaceMapStatus(w:Workspace,occupancy?:WorkspaceOccupancy):MapStatus {
  if(occupancy?.occupied) return occupancy.periodDays>1 && (occupancy.occupiedDates?.length ?? occupancy.periodDays)<occupancy.periodDays?'partial':'occupied'
  if(!w.enabled||!w.assignable) return 'blocked'
  return occupancy?'available':'unknown'
}
export function meetingMapStatus(calendar:MeetingAvailability|undefined,time:string):MapStatus {
  if(!calendar) return 'unknown'
  if(!calendar.room.active) return 'blocked'
  const slot=calendar.slots.find(s=>s.startTime===time)
  return slot?.status==='APPROVED'?'occupied':slot?.status==='AVAILABLE'?'available':'blocked'
}
export function occupancyStatistics(workspaces:Workspace[],availability:Availability|null) {
  if(!availability) return null
  const desks=workspaces.filter(w=>w.kind==='workstation')
  if(desks.some(w=>!availability[w.id])) return null
  const counts={available:0,occupied:0,blocked:0,partial:0,total:desks.length,percentage:0}
  for(const w of desks){
    const state=workspaceMapStatus(w,availability[w.id])
    if(state==='occupied'||state==='partial'){counts.occupied++;if(state==='partial')counts.partial++}
    else if(state==='blocked')counts.blocked++
    else counts.available++
  }
  counts.percentage=counts.total?Math.round(counts.occupied/counts.total*100):0
  return counts
}
export function matchesMapSpace(space:Workspace|MeetingRoom,status:MapStatus,query:string,filter:MapFilter) {
  const meeting='capacity' in space
  const text=meeting?`${space.id} ${space.name}`:`${space.id} ${space.island || ''}`
  return text.toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter==='all'||(filter==='meeting'?meeting:filter==='occupied'?['occupied','partial'].includes(status):filter==='available'?status==='available':!meeting&&space.kind===filter))
}
export function mapZoom(value:number) { return Math.round(Math.min(2,Math.max(.7,value))*10)/10 }
export function workspaceActions(role:string,kind:'workstation'|'office',eligible:boolean) {
  return { assign:eligible&&(role==='Admin'||(role==='Inventory Manager'&&kind==='workstation')),request:eligible&&role!=='Admin',configure:role==='Admin' }
}
export type AttendanceDay={date:string;workspaceId?:string|null;status:'OFFICE'|'REMOTE'|'UNASSIGNED'|'CONFLICT'}
export function calendarWeeks(days:AttendanceDay[]) {
  const weeks:{monday:string;days:(AttendanceDay|null)[]}[]=[]
  for(const item of days){
    const date=new Date(`${item.date}T00:00:00Z`),index=(date.getUTCDay()+6)%7
    date.setUTCDate(date.getUTCDate()-index)
    const monday=date.toISOString().slice(0,10)
    let week=weeks.find(w=>w.monday===monday)
    if(!week){week={monday,days:Array(7).fill(null)};weeks.push(week)}
    week.days[index]=item
  }
  return weeks
}
