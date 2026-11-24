import { useEffect, useState } from 'react'
import type { ApiFetch } from '../../shared/api/apiClient'
import type { AuthUser } from '../auth/authTypes'
import { Modal } from '../../shared/components/Modal'
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from './officeApi'
import { localToday, shiftDate } from './workspaceView'
import { selectMeetingSlots, timeLabel } from './meetingView'
import type { MeetingAvailability, MeetingDraft, MeetingRequest, MeetingRoom } from './meetingView'

const emptyDraft:MeetingDraft={roomId:'',date:localToday(),startTime:'10:00',endTime:'11:00',title:'',description:'',participants:1}
const times=Array.from({length:49},(_,i)=>timeLabel(i*30))
type Audit={id:number;action:string;reason:string;createdAt:string;reservationId:number|null}

function MeetingForm({rooms,initial,busy,onSave,editing=false}:{rooms:MeetingRoom[];initial:Partial<MeetingDraft>;busy:boolean;onSave:(draft:MeetingDraft,comment:string)=>void;editing?:boolean}) {
  const [draft,setDraft]=useState<MeetingDraft>({roomId:initial.roomId || '',date:initial.date || emptyDraft.date,startTime:initial.startTime || emptyDraft.startTime,endTime:initial.endTime || emptyDraft.endTime,title:initial.title || '',description:initial.description || '',participants:initial.participants || 1}),[comment,setComment]=useState('')
  useEffect(()=>{
    setDraft(d=>({...d,roomId:initial.roomId || d.roomId,date:initial.date || d.date,startTime:initial.startTime || d.startTime,endTime:initial.endTime || d.endTime}))
  },[initial.roomId,initial.date,initial.startTime,initial.endTime])
  function update(key:keyof MeetingDraft,value:string|number) { setDraft(d=>({...d,[key]:value})) }
  const room=rooms.find(r=>r.id===draft.roomId)
  return <form className="office-assignment-form meeting-form" onSubmit={e=>{e.preventDefault();onSave(draft,comment)}}>
    <h2>{editing?'Modify approved reservation':'New reservation request'}</h2>
    <fieldset disabled={busy}><legend className="sr-only">Meeting details</legend>
      <div className="office-form-grid">
        <label>Room<select required value={draft.roomId} onChange={e=>update('roomId',e.target.value)}><option value="">Choose a room</option>{rooms.map(r=><option key={r.id} value={r.id} disabled={!r.active}>{r.name} · {r.capacity} people{!r.active?' · Blocked':''}</option>)}</select></label>
        <label>Date<input required type="date" min={localToday()} value={draft.date} onChange={e=>update('date',e.target.value)} /></label>
        <label>Expected participants<input required type="number" min={1} max={room?.capacity || 1000} value={draft.participants} onChange={e=>update('participants',Number(e.target.value))} /></label>
        <label>Start time<select required value={draft.startTime} onChange={e=>update('startTime',e.target.value)}>{times.slice(0,-1).map(t=><option key={t}>{t}</option>)}</select></label>
        <label>End time<select required value={draft.endTime} onChange={e=>update('endTime',e.target.value)}>{times.slice(1).map(t=><option key={t}>{t}</option>)}</select></label>
      </div>
      <label>Meeting title<input required maxLength={200} value={draft.title} onChange={e=>update('title',e.target.value)} /></label>
      <label>Description (optional)<textarea maxLength={4000} value={draft.description} onChange={e=>update('description',e.target.value)} /></label>
      {editing && <label>Audit reason<textarea required maxLength={4000} value={comment} onChange={e=>setComment(e.target.value)} /></label>}
      <p>All times use Africa/Casablanca, in 30-minute increments. {room && `${room.name} opens ${room.opensAt}–${room.closesAt}. `}
        {editing?'Availability is checked before applying the change.':'Submitting creates a PENDING request and does not reserve the room.'}</p>
      <button className="office-primary" type="submit" disabled={!room?.active || draft.endTime<=draft.startTime}>{editing?'Save reservation change':'Submit request'}</button>
    </fieldset>
  </form>
}

function RoomSettings({room,busy,onSave}:{room:MeetingRoom;busy:boolean;onSave:(value:Omit<MeetingRoom,'id'>)=>void}) {
  const [value,setValue]=useState({...room}),[features,setFeatures]=useState(room.features.join(', '))
  return <form className="meeting-settings office-assignment-form" onSubmit={e=>{e.preventDefault();onSave({name:value.name,capacity:value.capacity,description:value.description,active:value.active,opensAt:value.opensAt,closesAt:value.closesAt,version:value.version,features:features.split(',').map(s=>s.trim()).filter(Boolean)})}}>
    <fieldset disabled={busy}><legend className="sr-only">Room configuration</legend>
      <label>Name<input required maxLength={100} value={value.name} onChange={e=>setValue(v=>({...v,name:e.target.value}))} /></label>
      <label>Capacity<input required type="number" min={1} max={1000} value={value.capacity} onChange={e=>setValue(v=>({...v,capacity:Number(e.target.value)}))} /></label>
      <label>Description<textarea maxLength={4000} value={value.description} onChange={e=>setValue(v=>({...v,description:e.target.value}))} /></label>
      <label>Opens at<select value={value.opensAt} onChange={e=>setValue(v=>({...v,opensAt:e.target.value}))}>{times.slice(0,-1).map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Closes at<select value={value.closesAt} onChange={e=>setValue(v=>({...v,closesAt:e.target.value}))}>{times.slice(1).map(t=><option key={t}>{t}</option>)}</select></label>
      <label>Equipment / features (comma separated)<input value={features} maxLength={2000} onChange={e=>setFeatures(e.target.value)} /></label>
      <label className="meeting-checkbox"><input type="checkbox" checked={value.active} onChange={e=>setValue(v=>({...v,active:e.target.checked}))} /> Active</label>
      <p>Opening hours apply every day. Blocking a room or restricting its hours/capacity requires affected approved meetings to be cancelled or rescheduled first.</p>
      <button className="office-primary" type="submit">Save room settings</button>
    </fieldset>
  </form>
}

export function MeetingRoomsPage({apiFetch,currentUser,initialRoomId,initialDate}:{apiFetch:ApiFetch;currentUser:AuthUser;initialRoomId?:string;initialDate?:string}) {
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision(),admin=currentUser.role==='Admin',manager=currentUser.role==='Inventory Manager'
  const [rooms,setRooms]=useState<MeetingRoom[]>([]),[requests,setRequests]=useState<MeetingRequest[]>([])
  const [roomId,setRoom]=useState(initialRoomId || ''),[date,setDate]=useState(initialDate || localToday())
  const [calendar,setCalendar]=useState<MeetingAvailability|null>(null),[selection,setSelection]=useState<[number,number]|null>(null)
  const [status,setStatus]=useState('ALL'),[scope,setScope]=useState(admin?'ALL':manager?'TEAM':'MY')
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
  const [comments,setComments]=useState<Record<number,string>>({}),[settings,setSettings]=useState(false),[editing,setEditing]=useState<MeetingRequest|null>(null)
  const [blockStart,setBlockStart]=useState('10:00'),[blockEnd,setBlockEnd]=useState('11:00'),[blockReason,setBlockReason]=useState(''),[removeReason,setRemoveReason]=useState('')
  const [audit,setAudit]=useState<Audit[]>([]),[stats,setStats]=useState<{roomId:string;approved:number;pending:number;bookedMinutes:number}[]>([])
  useEffect(()=>{
    let active=true
    setLoading(true)
    Promise.all([officeCall(api.current,'meeting-rooms'),officeCall(api.current,'meeting-room-requests')]).then(([r,q])=>{
      if(active){setRooms(r);setRequests(q);setRoom(id=>r.some((room:MeetingRoom)=>room.id===id)?id:r[0]?.id || '')}
    }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[api,revision])
  useEffect(()=>{
    if(!roomId || !date)return
    let active=true
    setCalendar(null);setSelection(null)
    Promise.all([officeCall(api.current,`meeting-rooms/${encodeURIComponent(roomId)}/availability?date=${date}`),
      admin?officeCall(api.current,`meeting-rooms/${encodeURIComponent(roomId)}/history`):[],admin?officeCall(api.current,`meeting-room-analytics?date=${date}`):null])
      .then(([c,h,s])=>{if(active){setCalendar(c);setAudit(h);setStats(s?.rooms || [])}}).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[api,roomId,date,admin,revision])
  async function action(path:string,body:unknown,method='POST',message='Saved successfully.') {
    if(busy)return
    setBusy(true);setError('');setNotice('')
    try {await officeCall(api.current,path,body,method);setNotice(message);setEditing(null);setSettings(false);announceOfficeChange()}
    catch(e){setError(e instanceof Error?e.message:'Meeting operation failed')}
    finally {setBusy(false)}
  }
  const room=rooms.find(r=>r.id===roomId),stat=stats.find(s=>s.roomId===roomId)
  const selectedStart=selection&&calendar?calendar.slots[selection[0]].startTime:undefined
  const selectedEnd=selection&&calendar?calendar.slots[selection[1]].endTime:undefined
  const filtered=requests.filter(r=>(status==='ALL'||r.status===status)&&(scope==='ALL'||(scope==='MY'?r.own:!r.own)))
  return <div className="office-workflow meeting-page">
    {error&&<p role="alert" className="office-alert">{error}</p>}{notice&&<p role="status" className="office-notice">{notice}</p>}
    {loading&&<p role="status">Loading meeting rooms…</p>}
    <div className="meeting-room-cards">{rooms.map(r=><button key={r.id} className={`meeting-room-card ${roomId===r.id?'selected':''}`} aria-pressed={roomId===r.id} onClick={()=>setRoom(r.id)}>
      <strong>{r.name}</strong><span>{r.capacity} people · {r.active?'Active':'Blocked'}</span><span>{r.opensAt}–{r.closesAt} · Africa/Casablanca</span>
      {r.description&&<span>{r.description}</span>}{!!r.features.length&&<span>{r.features.join(' · ')}</span>}
    </button>)}</div>
    <section className="office-profile"><div className="meeting-calendar-heading"><h2>{room?.name || 'Room'} · Daily availability</h2>
      <div className="office-actions"><button aria-label="Previous day" onClick={()=>setDate(d=>shiftDate(d,-1))}>&larr;</button>
        <label>Date<input type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}} /></label>
        <button aria-label="Next day" onClick={()=>setDate(d=>shiftDate(d,1))}>&rarr;</button>
        <button onClick={()=>setDate(localToday())}>Today</button><button onClick={()=>announceOfficeChange()}>Refresh calendar</button>
        {admin&&room&&<button onClick={()=>setSettings(true)}>Room settings</button>}
      </div></div>
      <p>Click an available slot, then a later slot to extend the meeting. Pending requests remain available for competing requests.</p>
      <div className="meeting-legend"><span className="available">Available</span><span className="approved">Approved</span><span className="pending">Pending (authorized)</span><span className="blocked">Blocked / closed / past</span><span className="selected">Selected</span></div>
      {!calendar&&roomId&&<p role="status">Loading availability…</p>}
      {calendar&&<div className="meeting-timeline" aria-label={`${room?.name} availability ${date}, Africa/Casablanca`}>
        {calendar.slots.map((slot,index)=>{
          const selected=selection&&index>=selection[0]&&index<=selection[1]
          const state=selected?'selected':slot.status==='APPROVED'?'approved':slot.status==='BLOCKED'?'blocked':slot.pending?'pending':'available'
          const approved=calendar.approved.filter(r=>r.startTime!<=slot.startTime&&r.endTime!>slot.startTime)
          const pending=calendar.pending.filter(r=>r.startTime<=slot.startTime&&r.endTime>slot.startTime)
          return <button type="button" className={`meeting-slot ${state}`} key={slot.startTime} disabled={slot.status!=='AVAILABLE'||busy}
            aria-pressed={Boolean(selected)} aria-label={`${slot.startTime} to ${slot.endTime}: ${state}${slot.pending?', pending requests do not reserve this slot':''}`}
            onClick={()=>setSelection(previous=>selectMeetingSlots(calendar.slots,index,previous))}>
            <strong>{slot.startTime}–{slot.endTime}</strong><span>{selected?'Selected':slot.status==='APPROVED'?'Occupied':slot.status==='BLOCKED'?'Unavailable':slot.pending?'Pending · available':'Available'}</span>
            {approved.map((r,i)=><small key={i}>{r.title || 'Private meeting'}</small>)}
            {pending.map(r=><small key={r.id}>{r.title} · {r.requesterName}</small>)}
          </button>
        })}
      </div>}
      {admin&&stat&&<p className="meeting-summary">Daily room summary: {stat.approved} approved · {stat.pending} pending · {stat.bookedMinutes} minutes booked</p>}
    </section>
    {currentUser.role!=='Viewer' && <MeetingForm rooms={rooms} initial={{roomId,date,startTime:selectedStart,endTime:selectedEnd}} busy={busy}
      onSave={draft=>void action('meeting-room-requests',draft,'POST','Request submitted · PENDING. The room is not reserved until approval.')} />}
    {admin&&room&&<details className="office-profile"><summary>Maintenance blocks · {room.name}</summary>
      <form onSubmit={e=>{e.preventDefault();void action(`meeting-rooms/${encodeURIComponent(roomId)}/blocks`,{date,startTime:blockStart,endTime:blockEnd,reason:blockReason})}}>
        <div className="office-form-grid"><label>Start time<select value={blockStart} onChange={e=>setBlockStart(e.target.value)}>{times.slice(0,-1).map(t=><option key={t}>{t}</option>)}</select></label>
          <label>End time<select value={blockEnd} onChange={e=>setBlockEnd(e.target.value)}>{times.slice(1).map(t=><option key={t}>{t}</option>)}</select></label></div>
        <label>Maintenance reason<textarea required maxLength={4000} value={blockReason} onChange={e=>setBlockReason(e.target.value)} /></label>
        <button disabled={busy||blockEnd<=blockStart} className="office-primary">Block interval on {date}</button>
      </form>
      <label>Reason for removing a block<input maxLength={4000} value={removeReason} onChange={e=>setRemoveReason(e.target.value)} /></label>
      {calendar?.blocks.map(b=><p key={b.id}>{b.startTime}–{b.endTime} · {b.reason} <button disabled={busy||!removeReason.trim()} onClick={()=>void action(`meeting-room-blocks/${b.id}/cancel`,{comment:removeReason})}>Remove block</button></p>)}
    </details>}
    <section className="meeting-inbox"><h2>Meeting reservations &amp; requests</h2>
      <div className="office-filters"><label>View<select value={scope} onChange={e=>setScope(e.target.value)}><option value="MY">My reservations</option>{manager&&<option value="TEAM">Team requests</option>}{admin&&<option value="ALL">All reservations</option>}</select></label>
        <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>{['ALL','PENDING','APPROVED','REJECTED','CANCELLED'].map(s=><option key={s}>{s}</option>)}</select></label></div>
      {!loading&&!filtered.length&&<p>No reservations match this view.</p>}
      {filtered.map(r=><article className="office-record" key={r.id} id={`MeetingRoomRequests-${r.id}`}>
        <h3>{r.title} <span className={`meeting-badge ${r.status.toLowerCase()}`}>{r.status}</span></h3>
        <p>{r.requesterName} · {r.roomName} · {r.date} · {r.startTime}–{r.endTime} · {r.durationMinutes} minutes · {r.participants} people</p>
        {r.description&&<p>{r.description}</p>}
        {r.decisionComment&&<p><strong>Decision:</strong> {r.decisionComment}</p>}
        {!!r.conflicts.length&&<div className="office-alert"><strong>Overlapping approved reservations</strong>{r.conflicts.map((c,i)=><p key={i}>{c.startTime}–{c.endTime} · {c.title || 'Occupied (details private)'}</p>)}</div>}
        {r.status==='PENDING'&&r.unavailableReason&&<p className="office-alert">{r.unavailableReason}</p>}
        {(r.canDecide||r.canCancel)&&<label>Decision / cancellation comment{admin?' (required for cancellation)':''}<textarea maxLength={4000} value={comments[r.id]||''} onChange={e=>setComments(c=>({...c,[r.id]:e.target.value}))} /></label>}
        <div className="office-actions">
          {r.canDecide&&<><button disabled={busy||!!r.conflicts.length||!!r.unavailableReason} onClick={()=>void action(`meeting-room-requests/${r.id}/approve`,{comment:comments[r.id]||''})}>Approve</button>
            <button disabled={busy||!comments[r.id]?.trim()} onClick={()=>void action(`meeting-room-requests/${r.id}/reject`,{comment:comments[r.id]||''})}>Reject</button></>}
          {r.canCancel&&<button disabled={busy||(admin&&!comments[r.id]?.trim())} onClick={()=>void action(`meeting-room-requests/${r.id}/cancel`,{comment:comments[r.id]||''})}>Cancel reservation</button>}
          {r.canModify&&<button disabled={busy} onClick={()=>setEditing(r)}>Modify approved reservation</button>}
          <button onClick={()=>{setRoom(r.roomId);setDate(r.date);document.querySelector('.meeting-calendar-heading')?.scrollIntoView({behavior:'smooth'})}}>View in calendar</button>
        </div>
      </article>)}
    </section>
    {admin&&<details className="office-profile"><summary>Room and reservation audit history</summary>{audit.map(a=><p key={a.id}>{a.createdAt} · {a.action} {a.reservationId?`#${a.reservationId}`:''} · {a.reason}</p>)}</details>}
    {settings&&room&&<Modal title={`Configure ${room.name}`} onClose={()=>setSettings(false)}>{error&&<p role="alert" className="office-alert">{error}</p>}<RoomSettings room={room} busy={busy} onSave={value=>void action(`meeting-rooms/${encodeURIComponent(room.id)}`,value,'PATCH')} /></Modal>}
    {editing&&<Modal title="Modify approved meeting" onClose={()=>setEditing(null)} maxWidth="max-w-4xl">
      {error&&<p role="alert" className="office-alert">{error}</p>}<MeetingForm key={editing.id} rooms={rooms} initial={editing} busy={busy} editing onSave={(draft,comment)=>void action(`meeting-room-requests/${editing.id}`,{...draft,comment},'PATCH')} />
    </Modal>}
  </div>
}

export function EmployeeMeetings({apiFetch,employeeId,onNavigate}:{apiFetch:ApiFetch;employeeId:number;onNavigate?:(page:string)=>void}) {
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision()
  const [rows,setRows]=useState<MeetingRequest[]>([]),[error,setError]=useState('')
  useEffect(()=>{
    let active=true
    officeCall(api.current,`employees/${employeeId}/meeting-reservations`).then(r=>{if(active){setRows(r);setError('')}}).catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[api,employeeId,revision])
  const upcoming=rows.filter(r=>['PENDING','APPROVED'].includes(r.status)&&new Date(r.endAt)>new Date()).sort((a,b)=>a.startAt.localeCompare(b.startAt))
  return <section className="meeting-profile"><h3>Meeting room reservations</h3>{error&&<p role="alert">{error}</p>}
    {!error&&!upcoming.length&&<p>No upcoming meeting reservations.</p>}
    {upcoming.slice(0,5).map(r=><p key={r.id}><strong>{r.title}</strong> · {r.roomName} · {r.date} {r.startTime}–{r.endTime} · {r.status}</p>)}
    {onNavigate&&<button onClick={()=>onNavigate('Meeting Room Reservations')}>Open meeting room calendar</button>}
  </section>
}
