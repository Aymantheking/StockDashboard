import { Modal } from "../../shared/components/Modal"
import { WorkspaceSchedulePreview } from "./WorkspaceSchedulePreview"
import { EmployeeMeetings } from "./MeetingRoomsPage"
﻿import { useEffect, useState } from "react"
import type { ApiFetch } from "../../shared/api/apiClient"
import type { AuthUser } from "../auth/authTypes"
import type { Workspace } from "./officeTypes"
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from "./officeApi"
import { assignmentStatus, filterAssignments, localToday, monday } from "./workspaceView"
import type { Assignment, AssignmentFilters, Employee, Profile, WorkMode, WorkspaceRequest } from "./workspaceView"
export { officeCall } from "./officeApi"
export type { Assignment } from "./workspaceView"

type Navigation = (page: string) => void
const attendanceLabel = { OFFICE: "Office", REMOTE: "Remote", UNASSIGNED: "Unassigned" }

export function AssignmentDetails({ assignment: a }: { assignment: Assignment }) {
  return <p><strong>{a.workspaceId}</strong> · {a.mode === "HYBRID" ? "Hybrid" : "Full présentiel"}<br />
    {a.startDate} → {a.endDate || "Indefinite"}
    {a.mode === "HYBRID" && <><br />Office week {a.officeWeek} · Reference Monday {a.referenceMonday}</>}
    {a.cancelled && " · Cancelled"}</p>
}

export function WorkspaceProfile({ apiFetch, employeeId, onNavigate }: { apiFetch: ApiFetch; employeeId?: number; onNavigate?: Navigation }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState("")
  const api = useOfficeFetch(apiFetch), revision = useOfficeRevision()
  useEffect(() => {
    let active = true
    setError("")
    officeCall(api.current, employeeId ? `employees/${employeeId}/profile` : "profile")
      .then(p => { if (active) setProfile(p) }).catch(e => { if (active) { setError(e.message); setProfile(null) } })
    return () => { active = false }
  }, [api, employeeId, revision])
  return <section className="office-profile">
    <h2>Workspace &amp; Equipment</h2>
    {error && <p role="alert" className="office-alert">{error}</p>}
    {!profile && !error && <p role="status">Loading profile…</p>}
    {profile && <WorkspaceProfileContents profile={profile} apiFetch={apiFetch} onNavigate={onNavigate}/>}
  </section>
}

export function WorkspaceProfileContents({profile,apiFetch,onNavigate}:{profile:Profile;apiFetch:ApiFetch;onNavigate?:Navigation}) {
  return <>

      <div className="workspace-profile-heading"><div><p className="office-eyebrow">EMPLOYEE WORKSPACE</p><h3>{profile.employee.name}</h3></div><span className={`office-status ${profile.currentAttendance==='OFFICE'?'available':'unavailable'}`}>{attendanceLabel[profile.currentAttendance]}</span></div>
      <div className="workspace-information-cards">
        <article className="workspace-information location"><span>Assigned location</span><strong>{profile.current?.workspaceId || 'Unassigned'}</strong><small>{profile.current?.mode==='HYBRID'?'Hybrid - alternating weeks':profile.current?'Full présentiel':'No workspace assigned'}</small></article>
        <article className="workspace-information"><span>Assignment period</span><strong>{profile.current?.startDate || 'Not scheduled'}</strong><small>{profile.current?`Until ${profile.current.endDate || 'further notice'}`:'Workspace is optional until assigned'}</small></article>
        <article className="workspace-information"><span>Next office week</span><strong>{profile.nextOfficeWeek?.startDate || 'Not scheduled'}</strong><small>{profile.nextOfficeWeek?`Next attendance ${profile.nextOfficeWeek.nextAttendanceDate}`:'No upcoming office attendance'}</small></article>
      </div>
      {onNavigate && <div className="office-actions">{profile.canAssign && <button onClick={() => onNavigate('Workstation Assignments')}>Manage workspace</button>}{profile.canRequest && <button onClick={() => onNavigate('My Workspace')}>Request change</button>}</div>}
      {!!profile.upcoming.length && <details><summary>Upcoming assignments ({profile.upcoming.length})</summary>{profile.upcoming.map(a => <AssignmentDetails key={a.id} assignment={a} />)}</details>}
      <WorkspaceSchedulePreview days={profile.attendance} continuousLocation={profile.current?.mode==='FULL_ONSITE'?profile.current.workspaceId:undefined}/>
      <div className="workspace-section-heading"><h3>Equipment in possession</h3><span>{profile.equipment.length} inventory records</span></div>
      {profile.equipment.length ? <ul className="office-equipment equipment-cards">{profile.equipment.map(e => <li key={e.id}><div><strong>{e.part.name}</strong><span className="equipment-state">Borrowed</span></div><span>{e.part.reference || 'No asset reference'} - {e.part.category}</span><small>Quantity {e.quantity} - Expected return {e.expectedReturnDate}</small></li>)}</ul> : <div className="workspace-empty-state">No equipment currently in possession.</div>}
      <EmployeeMeetings apiFetch={apiFetch} employeeId={profile.employee.id} onNavigate={onNavigate} />
      <details><summary>Workspace history ({profile.history.length})</summary>
        {profile.history.map(a => <AssignmentDetails key={a.id} assignment={a} />)}</details>
  </>
}

type Preview = { available: boolean; firstConflictDate: string | null; days: { date: string; office: boolean; available: boolean }[] }
function AssignmentForm({ apiFetch, direct, employees, workspaces, selectedWorkspace, selectedDate, employeeId, onEmployeeChange, onSaved }: {
  apiFetch: ApiFetch; direct: boolean; employees: Employee[]; workspaces: Workspace[]
  selectedWorkspace?: string; selectedDate?: string; employeeId: string
  onEmployeeChange: (value: string) => void; onSaved: () => void
}) {
  const [workspaceId, setWorkspace] = useState(selectedWorkspace || "")
  const [mode, setMode] = useState<WorkMode>("FULL_ONSITE")
  const [startDate, setStart] = useState(selectedDate || localToday()), [endDate, setEnd] = useState("")
  const [referenceMonday, setMonday] = useState(monday(selectedDate || localToday()))
  const [officeWeek, setWeek] = useState("A"), [reason, setReason] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null), [previewKey, setPreviewKey] = useState("")
  const [busy, setBusy] = useState(false), [error, setError] = useState("")
  const api = useOfficeFetch(apiFetch)
  const schedule = { workspaceId, mode, startDate, endDate: endDate || null,
    referenceMonday: mode === "HYBRID" ? referenceMonday : null, officeWeek: mode === "HYBRID" ? officeWeek : null }
  const payload = direct ? { ...schedule, employeeId: Number(employeeId) } : { ...schedule, reason }
  const key = JSON.stringify(direct ? { ...schedule, employeeId } : schedule)
  const eligible = workspaces.filter(w => w.enabled && w.assignable)
  const privateOffice = workspaces.find(w => w.id === workspaceId)?.kind === "office"
  const previewReady = preview && key === previewKey
  async function showPreview() {
    setBusy(true); setError("")
    try {
      const result = await officeCall(api.current, direct ? "assignments/preview" : "requests/preview", direct ? { ...schedule, employeeId: Number(employeeId) } : schedule)
      setPreview(result); setPreviewKey(key)
    } catch (e) { setPreview(null); setError(e instanceof Error ? e.message : "Preview failed") }
    finally { setBusy(false) }
  }
  async function save() {
    if (busy || !previewReady || (direct && !preview.available)) return
    setBusy(true); setError("")
    try {
      await officeCall(api.current, direct ? "assignments" : "requests", payload)
      setPreview(null); setPreviewKey(""); setReason(""); onSaved(); announceOfficeChange()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save") }
    finally { setBusy(false) }
  }
  return <form className="office-assignment-form" onSubmit={e => { e.preventDefault(); void save() }}>
    <h2>{direct ? "Assign or change a workspace" : "Request a workspace change"}</h2>
    {error && <p className="office-alert" role="alert">{error}</p>}
    <fieldset disabled={busy}><legend className="sr-only">Workspace and schedule</legend>
      <div className="office-form-grid">
        {direct && <label>Employee<select required value={employeeId} onChange={e => onEmployeeChange(e.target.value)}>
          <option value="">Choose employee</option>{employees.filter(e => e.canAssign).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}
        <label>Workspace<select required value={workspaceId} onChange={e => { setWorkspace(e.target.value); if (workspaces.find(w => w.id === e.target.value)?.kind === "office") setMode("FULL_ONSITE") }}>
          <option value="">Choose workspace</option>{eligible.map(w => <option key={w.id} value={w.id}>{w.id}{w.kind === "office" ? " · Private office" : ""}</option>)}</select></label>
        <label>Working mode<select value={mode} onChange={e => setMode(e.target.value as WorkMode)}>
          <option value="FULL_ONSITE">Full présentiel</option><option value="HYBRID" disabled={privateOffice}>Hybrid · alternating weeks</option></select></label>
        <label>Start date<input required type="date" value={startDate} onChange={e => setStart(e.target.value)} /></label>
        <label>End date (optional)<input type="date" min={startDate} value={endDate} onChange={e => setEnd(e.target.value)} /></label>
        {mode === "HYBRID" && <>
          <label>Reference Monday<input required type="date" value={referenceMonday} onChange={e => setMonday(e.target.value)} /></label>
          <label>Office week<select value={officeWeek} onChange={e => setWeek(e.target.value)}>
            <option value="A">Week A · reference Monday's week</option><option value="B">Week B · following week</option></select></label>
        </>}
      </div>
      {!direct && <label>Reason<textarea required maxLength={4000} value={reason} onChange={e => setReason(e.target.value)} /></label>}
      <p>Dates use Africa/Casablanca. {mode === "HYBRID" && "Office and remote weeks repeat every two weeks. "}
        A finite change replaces the schedule within its dates; the previous schedule resumes afterward.</p>
      {privateOffice && !direct && <p>Private-office changes require Admin approval.</p>}
      <div className="office-actions"><button type="button" onClick={() => void showPreview()} disabled={!workspaceId || !startDate || (direct && !employeeId)}>Preview schedule &amp; availability</button></div>
      {previewReady && <>
        <p className={preview.available ? "office-notice" : "office-alert"} role="status">{preview.available
          ? "Available throughout the proposed assignment. Availability will be checked again when saved or approved."
          : `Occupancy conflict from ${preview.firstConflictDate}. ${direct ? "Choose another workspace or schedule." : "You may submit a request; it cannot be approved while the conflict remains."}`}</p>
        <WorkspaceSchedulePreview continuousLocation={mode==='FULL_ONSITE'?workspaceId:undefined} days={preview.days.map(d=>({date:d.date,status:!d.available?'CONFLICT':d.office?'OFFICE':endDate&&d.date>endDate?'UNASSIGNED':'REMOTE'}))}/>

      </>}
      <button className="office-primary" disabled={!previewReady || (direct && !preview.available)} type="submit">{direct ? "Confirm assignment" : "Submit request"}</button>
    </fieldset>
  </form>
}

export function WorkspacePanel({ page, apiFetch, currentUser, workspaces, selectedWorkspace, selectedDate, onNavigate, onSaved }: {
  page: string; apiFetch: ApiFetch; currentUser: AuthUser; workspaces: Workspace[]
  selectedWorkspace?: string; selectedDate?: string; onNavigate?: Navigation; onSaved?: () => void
}) {
  const [employees, setEmployees] = useState<Employee[]>([]), [assignments, setAssignments] = useState<Assignment[]>([])
  const [requests, setRequests] = useState<WorkspaceRequest[]>([])
  const [audit, setAudit] = useState<{id: number; assignmentId: number; actorId: number; action: string; createdAt: string}[]>([])
  const [employeeId, setEmployee] = useState("")
  const [viewingEmployee, setViewingEmployee] = useState<number | null>(null)
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true)
  const [statusFilter, setStatus] = useState("ALL"), [comments, setComments] = useState<Record<number,string>>({})
  const [filters, setFilters] = useState<AssignmentFilters>({ search: "", division: "", mode: "", from: "", to: "", status: "CURRENT" })
  const api = useOfficeFetch(apiFetch), revision = useOfficeRevision()
  const admin = currentUser.role === "Admin", management = page === "Workstation Assignments"
  const canManage = admin || currentUser.role === "Inventory Manager"
  useEffect(() => {
    let active = true
    setError(""); setLoading(true)
    Promise.all([
      officeCall(api.current, "employees"), officeCall(api.current, "assignments"), officeCall(api.current, "requests"),
      admin ? officeCall(api.current, "history") : [],
    ]).then(([e,a,r,h]) => {
      if (active) { setEmployees(e); setAssignments(a); setRequests(r); setAudit(h) }
    }).catch(e => { if (active) setError(e.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [api, admin, revision])
  function saved() { setNotice("Saved successfully."); onSaved?.() }
  async function action(fn: () => Promise<unknown>) {
    setBusy(true); setError(""); setNotice("")
    try { await fn(); saved(); announceOfficeChange() }
    catch (e) { setError(e instanceof Error ? e.message : "Operation failed") }
    finally { setBusy(false) }
  }
  const visibleAssignments = filterAssignments(assignments, employees, filters)
  const formWorkspaces = workspaces.filter(w => !management || admin || w.kind === "workstation")
  function updateFilter(key: keyof AssignmentFilters, value: string) { setFilters(f => ({ ...f, [key]: value })) }
  return <div className="office-workflow">
    {error && <p className="office-alert" role="alert">{error}</p>}{notice && <p role="status" className="office-notice">{notice}</p>}
    {loading && <p role="status">Loading workspace records…</p>}
    {page === "My Workspace" && <WorkspaceProfile apiFetch={apiFetch} onNavigate={onNavigate} />}
    {((management && canManage) || (page === "My Workspace" && !admin)) && <AssignmentForm
      apiFetch={apiFetch} direct={management} employees={employees} workspaces={formWorkspaces}
      selectedWorkspace={selectedWorkspace} selectedDate={selectedDate} employeeId={employeeId} onEmployeeChange={setEmployee} onSaved={saved} />}
    {management && canManage && <>
      <section className="office-assignment-list"><h2>Workstation assignments</h2>
        <div className="office-filters">
          <label>Employee or workstation<input type="search" value={filters.search} onChange={e => updateFilter("search", e.target.value)} placeholder="Name or WS-012" /></label>
          <label>Division<select value={filters.division} onChange={e => updateFilter("division", e.target.value)}><option value="">All divisions</option>
            {[...new Set(employees.map(e => e.division))].sort().map(d => <option key={d}>{d}</option>)}</select></label>
          <label>Working mode<select value={filters.mode} onChange={e => updateFilter("mode", e.target.value)}><option value="">All modes</option><option value="FULL_ONSITE">Full présentiel</option><option value="HYBRID">Hybrid</option></select></label>
          <label>Status<select value={filters.status} onChange={e => updateFilter("status", e.target.value)}><option value="CURRENT">Active &amp; upcoming</option>
            {["ALL","ACTIVE","UPCOMING","ENDED","CANCELLED"].map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Period from<input type="date" value={filters.from} max={filters.to || undefined} onChange={e => updateFilter("from", e.target.value)} /></label>
          <label>Period to<input type="date" min={filters.from || undefined} value={filters.to} onChange={e => updateFilter("to", e.target.value)} /></label>
        </div>
        <p role="status">{visibleAssignments.length} matching assignments</p>
        {visibleAssignments.map(a => <article className="office-record" key={a.id}>
          <div><strong>{employees.find(e => e.id === a.employeeId)?.name}</strong> · {employees.find(e => e.id === a.employeeId)?.division}
            <span className="office-status">{assignmentStatus(a)}</span></div>
          <AssignmentDetails assignment={a} />
          <div className="office-actions"><button onClick={() => setViewingEmployee(a.employeeId)}>View employee profile</button>
            {!a.cancelled && employees.find(e => e.id === a.employeeId)?.canAssign && (admin || workspaces.find(w => w.id === a.workspaceId)?.kind !== "office") && <>
              <button onClick={() => { setEmployee(String(a.employeeId)); document.querySelector(".office-assignment-form")?.scrollIntoView({ behavior: "smooth" }) }}>Reassign employee</button>
              <button disabled={busy} onClick={() => void action(() => officeCall(api.current, `assignments/${a.id}/cancel`, {}, "PATCH"))}>Cancel assignment</button>
            </>}
          </div>
        </article>)}
        {!loading && !visibleAssignments.length && <p>No assignments match these filters.</p>}
      </section>
      {admin && <details className="office-profile"><summary>Assignment audit history</summary>{audit.map(a => <p key={a.id}>#{a.assignmentId} · {a.action} · User {a.actorId} · {a.createdAt}</p>)}</details>}
    </>}
    {viewingEmployee && <Modal title="Employee profile" onClose={()=>setViewingEmployee(null)} maxWidth="max-w-5xl"><WorkspaceProfile apiFetch={apiFetch} employeeId={viewingEmployee} onNavigate={onNavigate}/></Modal>}
    {management && !canManage && <p role="alert">Only Admin and Managers can manage workspace assignments.</p>}
    {page === "Workspace Requests" && <section><h2>Workspace requests</h2>
      <label>Status<select value={statusFilter} onChange={e => setStatus(e.target.value)}>{["ALL","PENDING","APPROVED","REJECTED","CANCELLED"].map(s => <option key={s}>{s}</option>)}</select></label>
      <p>Pending requests do not reserve a workspace.</p>
      {requests.filter(r => statusFilter === "ALL" || r.status === statusFilter).map(r => <article className="office-record" id={`Workspace Requests-${r.id}`} key={r.id}>
        <h3>{r.employeeName} · {r.status}</h3>
        <p>Current workplace: {r.currentAssignment?.workspaceId || "Unassigned at submission"}</p>
        <AssignmentDetails assignment={r} /><p><strong>Reason:</strong> {r.reason}</p>
        <p>Approver: {r.approverName}</p><p>Submitted {r.createdAt} · Updated {r.updatedAt}</p>
        {r.decisionComment && <p>Decision: {r.decisionComment}</p>}
        {r.status === "PENDING" && <>
          {r.canDecide && <><label>Decision comment<textarea maxLength={4000} value={comments[r.id] || ""} onChange={e => setComments(c => ({...c, [r.id]: e.target.value}))} /></label>
            <div className="office-actions">
              <button disabled={busy || !r.canApprove} onClick={() => void action(() => officeCall(api.current, `requests/${r.id}`, { status: "APPROVED", decisionComment: comments[r.id] || "" }, "PATCH"))}>Approve</button>
              <button disabled={busy || !comments[r.id]?.trim()} onClick={() => void action(() => officeCall(api.current, `requests/${r.id}`, { status: "REJECTED", decisionComment: comments[r.id] || "" }, "PATCH"))}>Reject</button>
            </div>{!r.canApprove && <p>Admin approval is required for private offices.</p>}</>}
          {r.own && <button disabled={busy} onClick={() => void action(() => officeCall(api.current, `requests/${r.id}`, { status: "CANCELLED" }, "PATCH"))}>Cancel request</button>}
        </>}
      </article>)}
      {!loading && !requests.filter(r => statusFilter === "ALL" || r.status === statusFilter).length && <p>No workspace requests match this status.</p>}
    </section>}
  </div>
}
