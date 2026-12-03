import { Check, XCircle, Ban, Eye } from "lucide-react"
import { IconButton } from "../../shared/components/IconButton"
import { ConfirmModal } from "../../shared/components/ConfirmModal"
import { OfficeRequestTable, RequestStatus } from "./OfficeRequestTable"
import { WorkspaceAssignmentForm } from "./WorkspaceAssignmentForm"
import { EmployeeAssignmentControls } from "./EmployeeAssignmentControls"
import { Modal } from "../../shared/components/Modal"
import { WorkspaceSchedulePreview } from "./WorkspaceSchedulePreview"
import { EmployeeMeetings } from "./MeetingRoomsPage"
import { useEffect, useState } from "react"
import type { ApiFetch } from "../../shared/api/apiClient"
import type { AuthUser } from "../auth/authTypes"
import type { Workspace } from "./officeTypes"
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from "./officeApi"
import { hasLinkedWorkspaceProfile } from "./workspaceView"
import type { Assignment, Employee, Profile, WorkspaceRequest } from "./workspaceView"
export type { Assignment } from "./workspaceView"

type Navigation = (page: string) => void
const attendanceLabel = { OFFICE: "Office", REMOTE: "Remote", UNASSIGNED: "Unassigned" }

export function AssignmentDetails({ assignment: a }: { assignment: Assignment }) {
  return <p><strong>{a.workspaceId}</strong> · {a.mode === "HYBRID" ? "Hybrid" : "Full présentiel"}<br />
    {a.startDate} → {a.endDate || "Indefinite"}
    {a.mode === "HYBRID" && <><br />Office week {a.officeWeek} · Reference Monday {a.referenceMonday}</>}
    {a.cancelled && " · Cancelled"}</p>
}

export function WorkspaceProfile({ apiFetch, employeeId, onNavigate, currentUser }: { apiFetch: ApiFetch; employeeId?: number; onNavigate?: Navigation; currentUser?: AuthUser }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState("")
  const api = useOfficeFetch(apiFetch), revision = useOfficeRevision()
  useEffect(() => {
    let active = true
    officeCall(api.current, employeeId ? `employees/${employeeId}/profile` : "profile")
      .then(p => { if (active) { setProfile(p); setError("") } }).catch(e => { if (active) { setError(e.message); setProfile(null) } })
    return () => { active = false }
  }, [api, employeeId, revision])
  return <section className="office-profile">
    <h2>Workspace &amp; Equipment</h2>
    {error && <p role="alert" className="office-alert">{error}</p>}
    {!profile && !error && <p role="status">Loading profile…</p>}
    {profile && <WorkspaceProfileContents profile={profile} apiFetch={apiFetch} onNavigate={onNavigate} currentUser={currentUser}/>}
  </section>
}

export function WorkspaceProfileContents({profile,apiFetch,onNavigate,currentUser}:{profile:Profile;apiFetch:ApiFetch;onNavigate?:Navigation;currentUser?:AuthUser}) {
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
      {profile.canAssign && currentUser && <EmployeeAssignmentControls profile={profile} apiFetch={apiFetch} currentUser={currentUser}/>}
      <details><summary>Workspace history ({profile.history.length})</summary>
        {profile.history.map(a => <AssignmentDetails key={a.id} assignment={a} />)}</details>
  </>
}

function requestPeriod(r:WorkspaceRequest){return `${r.startDate} – ${r.endDate || 'Indefinite'}`}
function requestDate(value:string){return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',dateStyle:'medium'}).format(new Date(value))}
export function WorkspaceRequestDetails({request,apiFetch}:{request:WorkspaceRequest;apiFetch:ApiFetch}){
  const api=useOfficeFetch(apiFetch),[days,setDays]=useState<{date:string;office:boolean}[]>([]),[error,setError]=useState('')
  const {id,mode,startDate,endDate,referenceMonday,officeWeek}=request
  const scheduleKey = JSON.stringify([id,mode,startDate,endDate,referenceMonday,officeWeek])
  const [previousSchedule,setPreviousSchedule] = useState(scheduleKey)
  if (previousSchedule !== scheduleKey) { setPreviousSchedule(scheduleKey); setDays([]); setError('') }
  useEffect(()=>{let active=true;officeCall(api.current,'preview',{mode,startDate,endDate,referenceMonday,officeWeek}).then(d=>{if(active)setDays(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,id,mode,startDate,endDate,referenceMonday,officeWeek])
  return <div className="office-request-detail"><div className="office-section-header"><div><h3>{request.employeeName}</h3><p>{request.approverName} · Approver</p></div><RequestStatus status={request.status}/></div>
    <dl className="office-detail-grid"><div><dt>Current workspace</dt><dd>{request.currentAssignment?.workspaceId || 'Unassigned'}</dd></div><div><dt>Requested workspace</dt><dd>{request.workspaceId}</dd></div><div><dt>Working mode</dt><dd>{request.mode==='HYBRID'?'Hybrid':'Full Présentiel'}</dd></div><div><dt>Effective period</dt><dd>{requestPeriod(request)}</dd></div></dl>
    <section><h4>Reason</h4><p>{request.reason}</p></section>
    {error&&<p role="alert" className="office-alert">{error}</p>}{days.length>0&&<WorkspaceSchedulePreview continuousLocation={request.mode==='FULL_ONSITE'?request.workspaceId:undefined} days={days.map(d=>({date:d.date,status:d.office?'OFFICE':request.endDate&&d.date>request.endDate?'UNASSIGNED':'REMOTE'}))}/>}
    <section className="office-request-history"><h4>Request history</h4><p>Submitted {requestDate(request.createdAt)}</p><p>{request.status==='PENDING'?`Awaiting ${request.approverName}`:`${request.status==='APPROVED'?'Approved':request.status==='REJECTED'?'Rejected':'Cancelled'} · ${requestDate(request.updatedAt)}`}</p>{request.decisionComment&&<p><strong>Decision comment:</strong> {request.decisionComment}</p>}</section>
  </div>
}
export function WorkspacePanel({page,apiFetch,currentUser,workspaces,selectedWorkspace,selectedDate,initialAssignment,onNavigate,onSaved}:{
  page:string;apiFetch:ApiFetch;currentUser:AuthUser;workspaces:Workspace[];selectedWorkspace?:string;selectedDate?:string;initialAssignment?:Assignment;onNavigate?:Navigation;onSaved?:()=>void
}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision(),management=page==='Workstation Assignments',requestPage=page==='Workspace Requests'
  const canManage=['Admin','Inventory Manager'].includes(currentUser.role),admin=currentUser.role==='Admin'
  const [employees,setEmployees]=useState<Employee[]>([]),[requests,setRequests]=useState<WorkspaceRequest[]>([]),[employeeId,setEmployee]=useState(initialAssignment?String(initialAssignment.employeeId):'')
  const [loadedRevision,setLoadedRevision]=useState(-1),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[selected,setSelected]=useState<number|null>(null)
  const [decision,setDecision]=useState<{request:WorkspaceRequest;status:'APPROVED'|'REJECTED'|'CANCELLED'}|null>(null)
  const loading = loadedRevision !== revision
  useEffect(()=>{let active=true;Promise.all([officeCall(api.current,'employees'),requestPage?officeCall(api.current,'requests'):[]]).then(([e,r])=>{if(active){setEmployees(e);setRequests(r);setError('')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoadedRevision(revision)});return()=>{active=false}},[api,requestPage,revision])
  const linked=hasLinkedWorkspaceProfile(employees,currentUser.email),selectedRequest=requests.find(r=>r.id===selected)
  const eligible=workspaces.filter(w=>!management||admin||w.kind==='workstation')
  function saved(){setNotice(management?'Workspace assignment saved.':'Request submitted for approval.');onSaved?.()}
  async function applyDecision(comment:string){const current=decision;setDecision(null);if(!current||busy)return;setBusy(true);setError('');try{await officeCall(api.current,`requests/${current.request.id}`,{status:current.status,decisionComment:comment},'PATCH');setNotice(`Request ${current.status.toLowerCase()}.`);announceOfficeChange()}catch(e){setError(e instanceof Error?e.message:'Could not update request')}finally{setBusy(false)}}
  function actions(r:WorkspaceRequest,view=true){return <>{view&&<IconButton icon={<Eye size={16}/>} label="View request details" onClick={()=>setSelected(r.id)}/>} {r.status==='PENDING'&&<>{r.canDecide&&<><IconButton icon={<Check size={16}/>} label="Approve workspace request" tone="green" disabled={busy||!r.canApprove} onClick={()=>setDecision({request:r,status:'APPROVED'})}/><IconButton icon={<XCircle size={16}/>} label="Reject workspace request" tone="red" disabled={busy} onClick={()=>setDecision({request:r,status:'REJECTED'})}/></>}{r.own&&<IconButton icon={<Ban size={16}/>} label="Cancel workspace request" disabled={busy} onClick={()=>setDecision({request:r,status:'CANCELLED'})}/>}</>}</>}
  return <div className="office-workflow">
    {error&&<p className="office-alert" role="alert">{error}</p>}{notice&&<p className="office-notice" role="status">{notice}</p>}
    {management&&canManage&&<WorkspaceAssignmentForm key={initialAssignment?.id || 'assign'} apiFetch={apiFetch} direct employees={employees} workspaces={eligible} selectedWorkspace={selectedWorkspace} selectedDate={selectedDate} initialAssignment={initialAssignment} employeeId={employeeId} onEmployeeChange={setEmployee} onSaved={saved} loading={loading}/>}
    {management&&!canManage&&<p role="alert">Only Admin and Managers can manage workspace assignments.</p>}
    {page==='My Workspace'&&(admin?<div className="office-context-note">Use Workstation Assignments to manage your workspace.<button className="office-secondary" onClick={()=>onNavigate?.('Workstation Assignments')}>Manage assignments</button></div>:<WorkspaceAssignmentForm apiFetch={apiFetch} direct={false} employees={employees} workspaces={eligible} selectedWorkspace={selectedWorkspace} selectedDate={selectedDate} employeeId="" onEmployeeChange={()=>{}} onSaved={saved} loading={loading} linkReady={linked}/>) }
    {requestPage&&<OfficeRequestTable title="Workspace request inbox" description="Review proposed workspace changes and track decisions." rows={requests} loading={loading} rowPrefix="Workspace Requests" searchText={canManage?r=>`${r.employeeName} ${r.workspaceId} ${r.currentAssignment?.workspaceId || ''}`:undefined} searchLabel="Search employee or workspace" actions={actions} columns={[
      {key:'employee',label:'Employee',render:r=><strong>{r.employeeName}</strong>},{key:'current',label:'Current',render:r=>r.currentAssignment?.workspaceId || 'Unassigned'},
      {key:'requested',label:'Requested',render:r=><strong>{r.workspaceId}</strong>},{key:'mode',label:'Working mode',render:r=>r.mode==='HYBRID'?'Hybrid':'Full Présentiel'},
      {key:'period',label:'Effective period',render:r=>requestPeriod(r)},{key:'date',label:'Requested',render:r=>requestDate(r.createdAt)},{key:'status',label:'Status',render:r=><RequestStatus status={r.status}/>},
    ]}/>}
    {selectedRequest&&<Modal title="Workspace request details" onClose={()=>setSelected(null)} maxWidth="max-w-4xl">{error&&<p className="office-alert" role="alert">{error}</p>}<WorkspaceRequestDetails request={selectedRequest} apiFetch={apiFetch}/><div className="office-actions">{actions(selectedRequest,false)}</div></Modal>}
    {decision&&<ConfirmModal title={decision.status==='APPROVED'?'Approve workspace change?':decision.status==='REJECTED'?'Reject workspace change?':'Cancel pending request?'} message={`${decision.request.employeeName} · ${decision.request.workspaceId} · ${requestPeriod(decision.request)}`} confirmLabel={decision.status==='APPROVED'?'Approve request':decision.status==='REJECTED'?'Reject request':'Cancel request'} tone={decision.status==='APPROVED'?'green':'red'} commentLabel={decision.status==='CANCELLED'?undefined:'Decision comment'} commentRequired={decision.status==='REJECTED'} onClose={()=>setDecision(null)} onConfirm={comment=>void applyDecision(comment)}/>}
  </div>
}
