import { useState } from 'react'
import { CalendarDays, UsersRound, Send, DoorOpen, Clock3 } from 'lucide-react'
import type { MeetingDraft, MeetingRoom } from './meetingView'
import { MEETING_START_TIMES, MEETING_END_TIMES, roomTimeOptions, selectedMeetingDuration } from './meetingView'
import { localToday } from './workspaceView'
export function MeetingForm({rooms,initial,busy,onSave,onContextChange,editing=false}:{rooms:MeetingRoom[];initial:Partial<MeetingDraft>;busy:boolean;onSave:(draft:MeetingDraft,comment:string)=>void;onContextChange?:(roomId:string,date:string)=>void;editing?:boolean}){
  const [draft,setDraft]=useState<MeetingDraft>({roomId:initial.roomId || '',date:initial.date || localToday(),startTime:initial.startTime || '10:00',endTime:initial.endTime || '11:00',title:initial.title || '',description:initial.description || '',participants:initial.participants || 1}),[comment,setComment]=useState('')
  const contextKey = JSON.stringify([initial.roomId, initial.date, initial.startTime, initial.endTime])
  const [previousContext, setPreviousContext] = useState(contextKey)
  if (previousContext !== contextKey) {
    setPreviousContext(contextKey)
    setDraft({...draft, roomId:initial.roomId || draft.roomId, date:initial.date || draft.date, startTime:initial.startTime || draft.startTime, endTime:initial.endTime || draft.endTime})
  }
  const room=rooms.find(r=>r.id===draft.roomId),options=roomTimeOptions(room),duration=selectedMeetingDuration(draft.startTime,draft.endTime)
  const validTimes=options.starts.includes(draft.startTime)&&options.ends.includes(draft.endTime)&&duration>0
  function update(key:keyof MeetingDraft,value:string|number){setDraft(d=>({...d,[key]:value}));if(key==='roomId')onContextChange?.(String(value),draft.date);if(key==='date')onContextChange?.(draft.roomId,String(value))}
  return <form className="office-assignment-form meeting-form office-workspace-form" onSubmit={e=>{e.preventDefault();if(validTimes&&room?.active)onSave(draft,comment)}}>
    <div className="office-section-header"><div><h2>{editing?'Modify reservation':'Reservation details'}</h2><p>{editing?'Update the approved meeting with an audit reason.':'Submit your meeting for approval.'}</p></div><span className="office-form-icon"><CalendarDays size={22}/></span></div>
    <fieldset disabled={busy}><legend className="sr-only">Meeting details</legend>
      <div className="office-form-grid two-columns"><label>Room<select required value={draft.roomId} onChange={e=>update('roomId',e.target.value)}><option value="">Choose a room</option>{rooms.map(r=><option key={r.id} value={r.id} disabled={!r.active}>{r.name} · {r.capacity} people</option>)}</select></label><label>Date<input required type="date" min={localToday()} value={draft.date} onChange={e=>{if(e.target.value)update('date',e.target.value)}}/></label>
        <label>Start time<select required value={options.starts.includes(draft.startTime)?draft.startTime:''} onChange={e=>update('startTime',e.target.value)}><option value="">Select time</option>{options.starts.map(t=><option key={t}>{t}</option>)}</select></label><label>End time<select required value={options.ends.includes(draft.endTime)?draft.endTime:''} onChange={e=>update('endTime',e.target.value)}><option value="">Select time</option>{options.ends.map(t=><option key={t}>{t}</option>)}</select></label>
      </div>
      <p className="office-period-summary"><Clock3 size={16}/>{validTimes?`${draft.startTime}–${draft.endTime} · ${duration} minutes`:'Choose an available interval'}<span>Africa/Casablanca</span></p>
      <label>Meeting title<input required maxLength={200} placeholder="e.g. Team planning" value={draft.title} onChange={e=>update('title',e.target.value)}/></label>
      <label><span className="office-label-icon"><UsersRound size={16}/>Expected participants</span><input required type="number" min={1} max={room?.capacity || 1000} value={draft.participants} onChange={e=>update('participants',Number(e.target.value))}/></label>
      <label>Description <small>(optional)</small><textarea maxLength={4000} rows={3} value={draft.description} onChange={e=>update('description',e.target.value)}/></label>
      {editing&&<label>Audit reason<textarea required maxLength={4000} rows={2} value={comment} onChange={e=>setComment(e.target.value)}/></label>}
      <p className="office-helper-text"><DoorOpen size={15}/>Room hours {options.opensAt}–{options.closesAt}. {editing?'Availability is rechecked on save.':'Pending requests do not reserve a room.'}</p>
      <footer className="office-form-actions"><button className="office-primary" type="submit" disabled={!room?.active||!validTimes||busy}><Send size={16}/>{busy?'Saving…':editing?'Save changes':'Submit request'}</button></footer>
    </fieldset>
  </form>
}
export function RoomSettings({room,busy,onSave}:{room:MeetingRoom;busy:boolean;onSave:(value:Omit<MeetingRoom,'id'>)=>void}){
  const [value,setValue]=useState({...room}),[features,setFeatures]=useState(room.features.join(', '))
  return <form className="meeting-settings office-workspace-form" onSubmit={e=>{e.preventDefault();onSave({name:value.name,capacity:value.capacity,description:value.description,active:value.active,opensAt:value.opensAt,closesAt:value.closesAt,version:value.version,features:features.split(',').map(s=>s.trim()).filter(Boolean)})}}><fieldset disabled={busy}><legend className="sr-only">Room configuration</legend>
    <div className="office-form-grid two-columns"><label>Name<input required maxLength={100} value={value.name} onChange={e=>setValue(v=>({...v,name:e.target.value}))}/></label><label>Capacity<input required type="number" min={1} max={1000} value={value.capacity} onChange={e=>setValue(v=>({...v,capacity:Number(e.target.value)}))}/></label>
      <label>Opens at<select required value={MEETING_START_TIMES.includes(value.opensAt)?value.opensAt:''} onChange={e=>setValue(v=>({...v,opensAt:e.target.value}))}><option value="">Select time</option>{MEETING_START_TIMES.map(t=><option key={t}>{t}</option>)}</select></label><label>Closes at<select required value={MEETING_END_TIMES.includes(value.closesAt)?value.closesAt:''} onChange={e=>setValue(v=>({...v,closesAt:e.target.value}))}><option value="">Select time</option>{MEETING_END_TIMES.map(t=><option key={t}>{t}</option>)}</select></label>
    </div><label>Description<textarea maxLength={4000} rows={2} value={value.description} onChange={e=>setValue(v=>({...v,description:e.target.value}))}/></label><label>Equipment / features <small>(comma separated)</small><input value={features} maxLength={2000} onChange={e=>setFeatures(e.target.value)}/></label><label className="office-inline-checkbox"><input type="checkbox" checked={value.active} onChange={e=>setValue(v=>({...v,active:e.target.checked}))}/>Active</label><p className="office-helper-text">Booking window: 06:00–20:00. Narrower hours remain in force.</p><button className="office-primary" type="submit">Save room settings</button>
  </fieldset></form>
}
