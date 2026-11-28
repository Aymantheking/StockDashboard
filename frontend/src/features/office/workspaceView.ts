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
export type AssignmentFilters = { search: string; division: string; mode: string; from: string; to: string; status: string }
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
export function assignmentStatus(a: Assignment, today = localToday()) {
  return a.cancelled ? "CANCELLED" : a.startDate > today ? "UPCOMING" : a.endDate && a.endDate < today ? "ENDED" : "ACTIVE"
}
export function filterAssignments(assignments: Assignment[], employees: Employee[], filters: AssignmentFilters, today = localToday()) {
  const byId = new Map(employees.map(e => [e.id, e]))
  return assignments.filter(a => {
    const e = byId.get(a.employeeId)
    const status = assignmentStatus(a, today)
    return `${e?.name || ""} ${a.workspaceId}`.toLowerCase().includes(filters.search.trim().toLowerCase()) &&
      (!filters.division || e?.division === filters.division) && (!filters.mode || a.mode === filters.mode) &&
      (!filters.from || !a.endDate || a.endDate >= filters.from) && (!filters.to || a.startDate <= filters.to) &&
      (filters.status === "ALL" || (filters.status === "CURRENT" ? ["ACTIVE", "UPCOMING"].includes(status) : filters.status === status))
  })
}


export function hasLinkedWorkspaceProfile(employees:Pick<Employee,'email'>[],email:string) {
  return employees.filter(e=>e.email.toLowerCase()===email.toLowerCase()).length===1
}
