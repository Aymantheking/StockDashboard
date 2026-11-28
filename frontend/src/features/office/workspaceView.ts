export type WorkMode = "FULL_ONSITE" | "HYBRID"
export type Assignment = {
  id: number; employeeId: number; workspaceId: string; mode: WorkMode
  startDate: string; endDate: string | null; referenceMonday: string | null
  officeWeek: "A" | "B" | null; cancelled: boolean
}
export type Employee = {
  id: number; name: string; email: string; division: string
  canAssign: boolean; responsibleManagerId: number | null
}
export type WorkspaceRequest = Assignment & {
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"
  employeeName: string; reason: string; decisionComment: string
  canDecide: boolean; canApprove: boolean; own: boolean
  approverName: string; currentAssignment: Assignment | null
  createdAt: string; updatedAt: string
}
export type Profile = {
  canAssign: boolean; canRequest: boolean; employee: { id: number; name: string }
  current: Assignment | null; upcoming: Assignment[]; history: Assignment[]
  currentAttendance: "OFFICE" | "REMOTE" | "UNASSIGNED"
  nextOfficeWeek: { startDate: string; endDate: string; nextAttendanceDate: string } | null
  attendance: { date: string; workspaceId: string | null; status: "OFFICE" | "REMOTE" | "UNASSIGNED" }[]
  equipment: { id: number; quantity: number; expectedReturnDate: string; part: { name: string; reference: string; category: string } }[]
}
export function localToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}
export function shiftDate(value: string, days: number) {
  const d = new Date(`${value}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
export function monday(value: string) {
  return shiftDate(value, -((new Date(`${value}T00:00:00Z`).getUTCDay() + 6) % 7))
}
export function hasLinkedWorkspaceProfile(employees:Pick<Employee,'email'>[],email:string) {
  return employees.filter(e=>e.email.toLowerCase()===email.toLowerCase()).length===1
}
