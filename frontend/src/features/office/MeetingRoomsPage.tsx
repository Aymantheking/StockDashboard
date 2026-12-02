import { useEffect, useState } from 'react'
import { CalendarDays, DoorOpen, UsersRound, Clock3, Eye, Check, XCircle, Ban, Pencil, Settings2, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ApiFetch } from '../../shared/api/apiClient'
import type { AuthUser } from '../auth/authTypes'
import { Modal } from '../../shared/components/Modal'
import { ConfirmModal } from '../../shared/components/ConfirmModal'
import { IconButton } from '../../shared/components/IconButton'
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from './officeApi'
import { localToday, shiftDate } from './workspaceView'
import { selectMeetingSlots, visibleMeetingSlots, roomTimeOptions, selectedMeetingDuration, MEETING_START_TIMES, MEETING_END_TIMES } from './meetingView'
import type { MeetingAvailability, MeetingRequest, MeetingRoom } from './meetingView'
import { MeetingForm, RoomSettings } from './MeetingReservationForms'
import { OfficeRequestTable, OfficeLoading, RequestStatus } from './OfficeRequestTable'

type Audit={id:number;action:string;reason:string;createdAt:string;reservationId:number|null}
type Decision={request:MeetingRequest;action:'approve'|'reject'|'cancel'}
export function MeetingAvailabilityCalendar({calendar,selection,busy,onSelect}:{calendar:MeetingAvailability;selection:[number,number]|null;busy:boolean;onSelect:(index:number)=>void}){
  const slots=visibleMeetingSlots(calendar.slots),start=selection?slots[selection[0]]?.startTime:'',end=selection?slots[selection[1]]?.endTime:''
  return <><div className="meeting-selection-summary"><Clock3 size={18}/><strong>{start&&end?`${start}–${end}`:'Choose a meeting interval'}</strong><span>{start&&end?`${selectedMeetingDuration(start,end)} minutes`:'30-minute slots · Africa/Casablanca'}</span></div>
    <div className="meeting-legend"><span className="available">Available</span><span className="approved">Approved</span><span className="pending">Pending · selectable</span><span className="blocked">Unavailable</span><span className="selected">Selected</span></div>
    <div className="meeting-timeline compact-timeline" aria-label={`${calendar.room.name} availability ${calendar.date}, 06:00 to 20:00, Africa/Casablanca`}>{slots.map((slot,index)=>{
      const selected=!!selection&&index>=selection[0]&&index<=selection[1],state=selected?'selected':slot.status==='APPROVED'?'approved':slot.status==='BLOCKED'?'blocked':slot.pending?'pending':'available'
      const approved=calendar.approved.filter(r=>r.startTime!<=slot.startTime&&r.endTime!>slot.startTime),pending=calendar.pending.filter(r=>r.startTime<=slot.startTime&&r.endTime>slot.startTime)
      return <button type="button" key={slot.startTime} className={`meeting-slot ${state}`} disabled={slot.status!=='AVAILABLE'||busy} aria-pressed={selected} aria-label={`${slot.startTime} to ${slot.endTime}: ${state}`} onClick={()=>onSelect(index)}>
        <strong>{slot.startTime}–{slot.endTime}</strong><span>{selected?'Selected':slot.status==='APPROVED'?'Reserved':slot.status==='BLOCKED'?'Unavailable':slot.pending?'Pending · free':'Available'}</span>
        {[...approved,...pending].filter(r=>r.title).map((r,i)=><small key={r.id || i} title={r.title}>{r.title}</small>)}
      </button>
    })}</div><p className="office-helper-text">Select a slot, then a later consecutive slot to extend your meeting.</p>
  </>
}
export function MeetingReservationDetails({request:r}:{request:MeetingRequest}){
  return <div className="office-request-detail"><div className="office-section-header"><div><h3>{r.title}</h3><p>{r.requesterName} · {r.roomName}</p></div><RequestStatus status={r.status}/></div>
    <dl className="office-detail-grid"><div><dt>Date & time</dt><dd>{r.date} · {r.startTime}–{r.endTime}</dd></div><div><dt>Duration</dt><dd>{r.durationMinutes} minutes</dd></div><div><dt>Participants</dt><dd>{r.participants} people</dd></div><div><dt>Time zone</dt><dd>Africa/Casablanca</dd></div></dl>
    {r.description&&<section><h4>Purpose</h4><p>{r.description}</p></section>}
    {!!r.conflicts.length&&<div className="office-alert"><strong>Overlapping approved reservations</strong>{r.conflicts.map((c,i)=><p key={i}>{c.startTime}–{c.endTime} · {c.title || 'Occupied · details private'}</p>)}</div>}
    {r.status==='PENDING'&&r.unavailableReason&&<p className="office-alert">{r.unavailableReason}</p>}
    {r.decisionComment&&<section><h4>Decision comment</h4><p>{r.decisionComment}</p></section>}<p className="office-helper-text">Submitted {new Date(r.createdAt).toLocaleString('en-GB',{timeZone:'Africa/Casablanca'})}</p>
  </div>
}
export function MeetingRoomsPage({apiFetch,currentUser,initialRoomId,initialDate}:{apiFetch:ApiFetch;currentUser:AuthUser;initialRoomId?:string;initialDate?:string}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision(),admin=currentUser.role==='Admin',manager=currentUser.role==='Inventory Manager'
  const [rooms,setRooms]=useState<MeetingRoom[]>([]),[requests,setRequests]=useState<MeetingRequest[]>([]),[calendars,setCalendars]=useState<Record<string,MeetingAvailability>>({})
  const [roomId,setRoom]=useState(initialRoomId || ''),[date,setDate]=useState(initialDate || localToday()),[selection,setSelection]=useState<[number,number]|null>(null)
  const [scope,setScope]=useState(admin?'ALL':manager?'TEAM':'MY'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loadedRevision,setLoadedRevision]=useState(-1)
  const [settings,setSettings]=useState(false),[editing,setEditing]=useState<MeetingRequest|null>(null),[selected,setSelected]=useState<number|null>(null),[decision,setDecision]=useState<Decision|null>(null)
  const [blockStart,setBlockStart]=useState('10:00'),[blockEnd,setBlockEnd]=useState('11:00'),[blockReason,setBlockReason]=useState(''),[removingBlock,setRemovingBlock]=useState<number|null>(null)
  const [audit,setAudit]=useState<Audit[]>([]),[stats,setStats]=useState<{roomId:string;approved:number;pending:number;bookedMinutes:number}[]>([])
  const loading = loadedRevision !== revision
  useEffect(()=>{let active=true;Promise.all([officeCall(api.current,'meeting-rooms'),officeCall(api.current,'meeting-room-requests')]).then(([r,q])=>{if(active){setRooms(r);setRequests(q);setRoom(id=>r.some((room:MeetingRoom)=>room.id===id)?id:r[0]?.id || '')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoadedRevision(revision)});return()=>{active=false}},[api,revision])
  useEffect(()=>{if(!rooms.length)return;let active=true;Promise.all(rooms.map(r=>officeCall(api.current,`meeting-rooms/${encodeURIComponent(r.id)}/availability?date=${date}`))).then(items=>{if(active)setCalendars(Object.fromEntries(items.map(c=>[c.room.id,c])))}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,rooms,date,revision])
  const contextKey = JSON.stringify([roomId,date,revision])
  const [previousContext,setPreviousContext] = useState(contextKey)
  if (previousContext !== contextKey) {
    setPreviousContext(contextKey)
    setSelection(null)
  }
  const [calendarSource,setCalendarSource] = useState({rooms,date,revision})
  if (calendarSource.rooms !== rooms || calendarSource.date !== date || calendarSource.revision !== revision) {
    setCalendarSource({rooms,date,revision})
    setCalendars({})
  }
  useEffect(()=>{if(!roomId||!admin)return;let active=true;Promise.all([officeCall(api.current,`meeting-rooms/${encodeURIComponent(roomId)}/history`),officeCall(api.current,`meeting-room-analytics?date=${date}`)]).then(([h,s])=>{if(active){setAudit(h);setStats(s.rooms)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,roomId,date,admin,revision])
  async function action(path:string,body:unknown,method='POST',message='Saved successfully.'){
    if(busy)return;setBusy(true);setError('');setNotice('');try{await officeCall(api.current,path,body,method);setNotice(message);setEditing(null);setSettings(false);announceOfficeChange()}catch(e){setError(e instanceof Error?e.message:'Meeting operation failed')}finally{setBusy(false)}
  }
  const room=rooms.find(r=>r.id===roomId),calendar=calendars[roomId],slots=calendar?visibleMeetingSlots(calendar.slots):[],stat=stats.find(s=>s.roomId===roomId)
  const selectedStart=selection?slots[selection[0]]?.startTime:undefined,selectedEnd=selection?slots[selection[1]]?.endTime:undefined
  const filtered=requests.filter(r=>scope==='ALL'||(scope==='MY'?r.own:!r.own)),selectedRequest=requests.find(r=>r.id===selected)
  async function decide(comment:string){const value=decision;setDecision(null);if(value)await action(`meeting-room-requests/${value.request.id}/${value.action}`,{comment},'POST',`Reservation ${value.action==='approve'?'approved':value.action==='reject'?'rejected':'cancelled'}.`)}
  function actions(r:MeetingRequest,view=true){return <>{view&&<IconButton icon={<Eye size={16}/>} label="View reservation details" onClick={()=>setSelected(r.id)}/>} {r.canDecide&&<><IconButton icon={<Check size={16}/>} label="Approve reservation" tone="green" disabled={busy||!!r.conflicts.length||!!r.unavailableReason} onClick={()=>setDecision({request:r,action:'approve'})}/><IconButton icon={<XCircle size={16}/>} label="Reject reservation" tone="red" disabled={busy} onClick={()=>setDecision({request:r,action:'reject'})}/></>}{r.canCancel&&<IconButton icon={<Ban size={16}/>} label="Cancel reservation" disabled={busy} onClick={()=>setDecision({request:r,action:'cancel'})}/>} {r.canModify&&<IconButton icon={<Pencil size={16}/>} label="Modify approved reservation" tone="purple" disabled={busy} onClick={()=>setEditing(r)}/>}</>}
  return <div className="office-workflow meeting-page">
    {error&&<p className="office-alert" role="alert">{error}</p>}{notice&&<p className="office-notice" role="status">{notice}</p>}{loading&&<OfficeLoading label="Loading meeting rooms…"/>}
    <div className="meeting-room-cards compact-room-cards">{rooms.map(r=>{const c=calendars[r.id],free=c?visibleMeetingSlots(c.slots).filter(s=>s.status==='AVAILABLE').length:null;return <button type="button" key={r.id} className={`meeting-room-card ${roomId===r.id?'selected':''}`} aria-pressed={roomId===r.id} onClick={()=>setRoom(r.id)}>
      <span className="room-card-icon"><DoorOpen size={23}/></span><span className="room-card-copy"><strong>{r.name}</strong><span><UsersRound size={14}/>{r.capacity} people</span><small>{roomTimeOptions(r).opensAt}–{roomTimeOptions(r).closesAt}</small></span><span className={`room-availability-pill ${!r.active?'blocked':free?'available':'unavailable'}`}>{!r.active?'Blocked':free===null?'Checking…':free?`${free} free slots`:'No free slots'}</span>
    </button>})}</div>
    <div className="meeting-booking-layout"><section className="office-profile meeting-calendar-card"><div className="office-section-header"><div><h2><CalendarDays size={19}/>{room?.name || 'Meeting room'}</h2><p>Daily availability · 06:00–20:00</p></div>{admin&&room&&<IconButton icon={<Settings2 size={18}/>} label="Room settings" onClick={()=>setSettings(true)}/>}</div>
      <div className="meeting-calendar-navigation"><IconButton icon={<ChevronLeft size={18}/>} label="Previous meeting day" onClick={()=>setDate(d=>shiftDate(d,-1))}/><label className="sr-only" htmlFor="meeting-calendar-date">Meeting date</label><input id="meeting-calendar-date" type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/><IconButton icon={<ChevronRight size={18}/>} label="Next meeting day" onClick={()=>setDate(d=>shiftDate(d,1))}/><button className="office-secondary" onClick={()=>setDate(localToday())}>Today</button><button className="office-secondary" onClick={()=>announceOfficeChange()}>Refresh</button></div>
      {calendar?<MeetingAvailabilityCalendar calendar={calendar} selection={selection} busy={busy} onSelect={index=>setSelection(previous=>selectMeetingSlots(slots,index,previous))}/>:<OfficeLoading label="Loading availability…"/>}
      {admin&&stat&&<p className="meeting-summary">{stat.approved} approved · {stat.pending} pending · {stat.bookedMinutes} booked minutes</p>}
    </section>{currentUser.role!=='Viewer'?<MeetingForm rooms={rooms} initial={{roomId,date,startTime:selectedStart,endTime:selectedEnd}} busy={busy} onContextChange={(id,day)=>{setRoom(id);setDate(day)}} onSave={draft=>void action('meeting-room-requests',draft,'POST','Request submitted · Pending approval.')}/>:<div className="office-context-note">Viewer access: availability and authorized reservation details only.</div>}</div>
    <OfficeRequestTable title="Meeting reservations" description="Track your meetings and review requests within your scope." rows={filtered} loading={loading} rowPrefix="MeetingRoomRequests" searchText={r=>`${r.title} ${r.requesterName} ${r.roomName} ${r.date}`} searchLabel="Search meeting, employee or room" extraFilters={<label className="office-scope-filter">View<select value={scope} onChange={e=>setScope(e.target.value)}><option value="MY">My reservations</option>{manager&&<option value="TEAM">Team requests</option>}{admin&&<option value="ALL">All reservations</option>}</select></label>} actions={actions} columns={[
      {key:'meeting',label:'Meeting',render:r=><span className="office-table-title"><strong>{r.title}</strong><small>{r.requesterName}</small></span>},{key:'room',label:'Room',render:r=>r.roomName},
      {key:'time',label:'Date & time',render:r=><span className="office-table-title"><strong>{r.date}</strong><small>{r.startTime}–{r.endTime} · {r.durationMinutes} min</small></span>},{key:'people',label:'People',render:r=>r.participants},
      {key:'status',label:'Status',render:r=><><RequestStatus status={r.status}/>{r.status==='PENDING'&&(r.conflicts.length>0||r.unavailableReason)&&<small className="office-conflict-label">Conflict / unavailable</small>}</>},
    ]}/>
    {admin&&room&&<details className="office-profile meeting-maintenance"><summary>Maintenance blocks · {room.name}</summary><form onSubmit={e=>{e.preventDefault();void action(`meeting-rooms/${encodeURIComponent(roomId)}/blocks`,{date,startTime:blockStart,endTime:blockEnd,reason:blockReason})}}><div className="office-form-grid two-columns"><label>Start<select value={blockStart} onChange={e=>setBlockStart(e.target.value)}>{MEETING_START_TIMES.map(t=><option key={t}>{t}</option>)}</select></label><label>End<select value={blockEnd} onChange={e=>setBlockEnd(e.target.value)}>{MEETING_END_TIMES.map(t=><option key={t}>{t}</option>)}</select></label></div><label>Maintenance reason<textarea required maxLength={4000} rows={2} value={blockReason} onChange={e=>setBlockReason(e.target.value)}/></label><button className="office-secondary" disabled={busy||blockEnd<=blockStart}>Block interval on {date}</button></form>
      {calendar?.blocks.map(b=><p className="meeting-maintenance-row" key={b.id}>{b.startTime}–{b.endTime} · {b.reason}<button className="office-secondary" disabled={busy} onClick={()=>setRemovingBlock(b.id!)}>Remove block</button></p>)}</details>}
    {admin&&<details className="office-profile"><summary>Room and reservation audit history</summary>{audit.map(a=><p className="office-audit-row" key={a.id}><time>{new Date(a.createdAt).toLocaleString('en-GB',{timeZone:'Africa/Casablanca'})}</time><strong>{a.action.toLowerCase().replaceAll('_',' ')}</strong><span>{a.reason}</span></p>)}</details>}
    {selectedRequest&&<Modal title="Meeting reservation details" onClose={()=>setSelected(null)} maxWidth="max-w-3xl">{error&&<p className="office-alert" role="alert">{error}</p>}<MeetingReservationDetails request={selectedRequest}/><div className="office-actions">{actions(selectedRequest,false)}<button className="office-secondary" onClick={()=>{setRoom(selectedRequest.roomId);setDate(selectedRequest.date);setSelected(null)}}>View in calendar</button></div></Modal>}
    {settings&&room&&<Modal title={`Configure ${room.name}`} onClose={()=>setSettings(false)}>{error&&<p role="alert" className="office-alert">{error}</p>}<RoomSettings room={room} busy={busy} onSave={value=>void action(`meeting-rooms/${encodeURIComponent(room.id)}`,value,'PATCH')}/></Modal>}
    {editing&&<Modal title="Modify approved meeting" onClose={()=>setEditing(null)} maxWidth="max-w-3xl">{error&&<p role="alert" className="office-alert">{error}</p>}<MeetingForm key={editing.id} rooms={rooms} initial={editing} busy={busy} editing onSave={(draft,comment)=>void action(`meeting-room-requests/${editing.id}`,{...draft,comment},'PATCH')}/></Modal>}
    {decision&&<ConfirmModal title={decision.action==='approve'?'Approve meeting?':decision.action==='reject'?'Reject meeting?':'Cancel reservation?'} message={`${decision.request.roomName} · ${decision.request.date} · ${decision.request.startTime}–${decision.request.endTime}`} confirmLabel={decision.action==='approve'?'Approve reservation':decision.action==='reject'?'Reject request':'Cancel reservation'} tone={decision.action==='approve'?'green':'red'} commentLabel={decision.action==='cancel'&&!admin?undefined:'Decision / audit comment'} commentRequired={decision.action==='reject'||(decision.action==='cancel'&&admin)} onClose={()=>setDecision(null)} onConfirm={comment=>void decide(comment)}/>}
    {removingBlock!==null&&<ConfirmModal title="Remove maintenance block?" message="This interval will be checked against room availability again." confirmLabel="Remove block" commentLabel="Audit reason" commentRequired onClose={()=>setRemovingBlock(null)} onConfirm={comment=>{const id=removingBlock;setRemovingBlock(null);void action(`meeting-room-blocks/${id}/cancel`,{comment})}}/>}
  </div>
}

export function EmployeeMeetings({apiFetch,employeeId,onNavigate}:{apiFetch:ApiFetch;employeeId:number;onNavigate?:(page:string)=>void}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision(),[rows,setRows]=useState<MeetingRequest[]>([]),[error,setError]=useState('')
  useEffect(()=>{let active=true;officeCall(api.current,`employees/${employeeId}/meeting-reservations`).then(r=>{if(active){setRows(r);setError('')}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,employeeId,revision])
  const upcoming=rows.filter(r=>['PENDING','APPROVED'].includes(r.status)&&new Date(r.endAt)>new Date()).sort((a,b)=>a.startAt.localeCompare(b.startAt))
  return <section className="meeting-profile"><h3>Meeting room reservations</h3>{error&&<p role="alert">{error}</p>}{!error&&!upcoming.length&&<p>No upcoming meeting reservations.</p>}{upcoming.slice(0,5).map(r=><p key={r.id}><strong>{r.title}</strong> · {r.roomName} · {r.date} {r.startTime}–{r.endTime} · <RequestStatus status={r.status}/></p>)}{onNavigate&&<button className="office-secondary" onClick={()=>onNavigate('Meeting Room Reservations')}>Open meeting room calendar</button>}</section>
}
