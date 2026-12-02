import { ConfirmModal } from '../../shared/components/ConfirmModal'
import type { Assignment } from './workspaceView'
import { visibleMeetingSlots, roomTimeOptions } from './meetingView'
import { useEffect, useState } from 'react'
import { MapPin, X, Settings2 } from 'lucide-react'
import type { AuthUser } from '../auth/authTypes'
import type { ApiFetch } from '../../shared/api/apiClient'
import type { Workspace, MeetingRoom } from './officeTypes'
import type { MeetingAvailability } from './meetingView'
import type { Availability } from './officeMapView'
import { statusLabels, workspaceMapStatus, workspaceActions, meetingMapStatus } from './officeMapView'
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from './officeApi'
import { shiftDate } from './workspaceView'

export function OfficeMapDetails({workspace,room,availability,meeting,selectedDate,selectedTime,week,currentUser,apiFetch,onNavigate,onClear,onConfigured,onEditAssignment,managedEmployees}:{
  workspace?:Workspace;room?:MeetingRoom;availability:Availability|null;meeting?:MeetingAvailability
  selectedDate:string;selectedTime:string;week:boolean;currentUser:AuthUser;apiFetch:ApiFetch
  onNavigate:(page:string)=>void;onClear:()=>void;onConfigured:()=>void;onEditAssignment?:(assignment:Assignment)=>void;managedEmployees:number[]
}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision()
  const [upcoming,setUpcoming]=useState<Availability|null>(null),[enabled,setEnabled]=useState(workspace?.enabled ?? true),[assignable,setAssignable]=useState(workspace?.assignable ?? false)
  const [cancelling,setCancelling]=useState<Assignment|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const { id:workspaceId, enabled:workspaceEnabled, assignable:workspaceAssignable } = workspace ?? {}
  const controlsKey = JSON.stringify([workspaceId,workspaceEnabled,workspaceAssignable])
  const upcomingKey = JSON.stringify([workspaceId,selectedDate,revision])
  const [previousControls,setPreviousControls] = useState(controlsKey)
  const [previousUpcoming,setPreviousUpcoming] = useState(upcomingKey)
  if (previousControls !== controlsKey) {
    setPreviousControls(controlsKey)
    setEnabled(workspaceEnabled ?? true)
    setAssignable(workspaceAssignable ?? false)
  }
  if (previousUpcoming !== upcomingKey) {
    setPreviousUpcoming(upcomingKey)
    setUpcoming(null)
  }
  useEffect(()=>{
    if(!workspaceId)return
    let active=true
    officeCall(api.current,`availability?date=${selectedDate}&week=true`).then(data=>{if(active)setUpcoming(data)}).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[api,workspaceId,selectedDate,revision])
  async function mutate(path:string,body:unknown,message:string){
    setBusy(true);setError('');setNotice('')
    try{await officeCall(api.current,path,body,'PATCH');setNotice(message);onConfigured();announceOfficeChange()}
    catch(e){setError(e instanceof Error?e.message:'Could not save changes')}
    finally{setBusy(false)}
  }
  const occupancy=workspace?availability?.[workspace.id]:undefined
  const status=workspace?workspaceMapStatus(workspace,occupancy):meetingMapStatus(meeting,selectedTime)
  const actions=workspace?workspaceActions(currentUser.role,workspace.kind,workspace.enabled&&workspace.assignable):null
  const days=Array.from({length:7},(_,i)=>shiftDate(selectedDate,i))
  return <section className="office-detail refined-detail" aria-label="Selected space details">
    <div className="office-detail-header"><h2>{workspace?.id || room?.name || 'Pick a space'}</h2>{(workspace||room)&&<button className="office-icon" aria-label="Clear selection" onClick={onClear}><X size={18}/></button>}</div>
    {error&&<p className="office-alert" role="alert">{error}</p>}{notice&&<p className="office-notice" role="status">{notice}</p>}
    {!workspace&&!room&&<div className="office-empty-selection"><MapPin size={30}/><h3>Your office at a glance.</h3><p>Select a workstation, private office or meeting room to see its availability and available actions.</p><div className="office-floor-counts"><span>80 workstations</span><span>7 private offices</span><span>3 meeting rooms</span></div></div>}
    {(workspace||room)&&<>
      <span className={`office-status ${status}`}>{statusLabels[status]}</span>
      <p className="space-type">{room?`Meeting room · ${room.capacity} people`:workspace?.kind==='office'?'Private office':`Open-space workstation · Island ${workspace?.island}`}</p>
      <dl className="office-properties"><dt>Floor</dt><dd>Scalian Casablanca · R+1</dd><dt>Date</dt><dd>{selectedDate}{week&&workspace?' + 6 days':''}</dd>{room&&<><dt>Time</dt><dd>{selectedTime} · 30 minutes</dd></>}</dl>
    </>}
    {workspace&&<>
      {week&&occupancy&&<p className="period-note">{occupancy.occupiedDates?`Occupied on ${occupancy.occupiedDates.length} of ${occupancy.periodDays} days in the selected period.`:occupancy.occupied?"Occupied during the selected period.":"Available during the selected period."}</p>}
      {occupancy?.occupied&&!occupancy.occupants.length&&<p>Occupied. Employee details are private.</p>}
      {occupancy?.occupants.map(a=><article className="space-assignment" key={a.id}><strong>{a.employeeName}</strong><span>{a.mode==='HYBRID'?'Hybrid · alternating weeks':'Full présentiel'}</span><small>{a.startDate} – {a.endDate || 'Indefinite'}</small>
        {(currentUser.role==='Admin'||(workspace.kind==='workstation'&&managedEmployees.includes(a.employeeId)))&&<div className="office-actions"><button onClick={()=>onEditAssignment?onEditAssignment(a):onNavigate('Workstation Assignments')}>Modify assignment</button><button disabled={busy} onClick={()=>setCancelling(a)}>Cancel assignment</button></div>}
      </article>)}
      <h3>Upcoming availability</h3>{upcoming?<div className="availability-strip">{days.map(d=>{const dates=upcoming[workspace.id]?.occupiedDates,occupied=dates?.includes(d);return <span key={d} className={!dates?'blocked':occupied?'occupied':workspace.enabled&&workspace.assignable?'available':'blocked'} title={`${d}: ${!dates?'Details unavailable':occupied?'Occupied':workspace.enabled&&workspace.assignable?'Available':'Unavailable'}`}><small>{new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',weekday:'short'}).format(new Date(d))}</small><strong>{Number(d.slice(-2))}</strong></span>})}</div>:<p role="status">Loading next seven days…</p>}
      <div className="office-actions space-primary-actions">{actions?.assign&&<button className="office-primary" disabled={!availability} onClick={()=>onNavigate('Workstation Assignments')}>Assign workspace</button>}{actions?.request&&<button disabled={!availability} onClick={()=>onNavigate('My Workspace')}>Request change</button>}<button onClick={()=>onNavigate('My Workspace')}>My workspace</button></div>
      {actions?.configure&&<details className="space-configuration"><summary><Settings2 size={15}/> Workspace settings</summary><form className="office-config" onSubmit={e=>{e.preventDefault();void mutate(`workspaces/${encodeURIComponent(workspace.id)}`,{enabled,assignable,version:workspace.version},'Workspace settings saved.')}}>
        <label><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/> In service</label>{workspace.kind==='office'&&<label><input type="checkbox" checked={assignable} disabled={busy} onChange={e=>setAssignable(e.target.checked)}/> Allow assignments</label>}
        <button className="office-primary" disabled={busy||(enabled===workspace.enabled&&assignable===workspace.assignable)}>Save settings</button>
      </form></details>}
      <p className="office-small-note">Assignments use Full présentiel or Hybrid. Availability is checked again before confirmation.</p>
    </>}
    {room&&<>
      {!meeting?<p role="status">Loading hourly availability…</p>:<>
        <dl className="office-properties"><dt>Opening hours</dt><dd>{roomTimeOptions(meeting.room).opensAt}–{roomTimeOptions(meeting.room).closesAt}</dd>{!!meeting.room.features.length&&<><dt>Features</dt><dd>{meeting.room.features.join(' · ')}</dd></>}</dl>
        <h3>Hourly availability</h3><div className="room-hourly-preview">{visibleMeetingSlots(meeting.slots).map(s=><span key={s.startTime} className={`${s.status.toLowerCase()} ${s.startTime===selectedTime?'current':''}`} title={`${s.startTime}–${s.endTime}: ${s.status.toLowerCase()}`}><time>{s.startTime}</time></span>)}</div>
        <h3>Next approved reservations</h3>{meeting.approved.filter(r=>r.endTime!>selectedTime).slice(0,3).map((r,i)=><p className="room-next-meeting" key={r.id || i}><strong>{r.title || 'Occupied · details private'}</strong><span>{r.startTime}–{r.endTime}{r.requesterName?` · ${r.requesterName}`:''}</span></p>)}
        {!meeting.approved.some(r=>r.endTime!>selectedTime)&&<p>No further approved meetings on this date.</p>}
        <button className="office-primary" onClick={()=>onNavigate('Meeting Room Reservations')}>{currentUser.role==='Viewer'?'Open hourly calendar':'Request a meeting room'}</button>
        <p className="office-small-note">Meeting rooms use hourly approval requests. Pending proposals do not reserve a room.</p>
      </>}
    </>}
    {cancelling&&<ConfirmModal title="Cancel workspace assignment?" message={`${cancelling.workspaceId} will no longer be occupied by this assignment. History is retained.`} confirmLabel="Cancel assignment" onClose={()=>setCancelling(null)} onConfirm={()=>{const id=cancelling.id;setCancelling(null);void mutate(`assignments/${id}/cancel`,{},'Assignment cancelled.')}}/>}
  </section>
}
