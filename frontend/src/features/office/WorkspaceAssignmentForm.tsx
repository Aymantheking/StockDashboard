import { useEffect, useState } from 'react'
import { Building2, Repeat2, UserRound, MapPin, CalendarDays, SearchCheck, Check } from 'lucide-react'
import type { ApiFetch } from '../../shared/api/apiClient'
import type { Workspace } from './officeTypes'
import type { Assignment, Employee, WorkMode } from './workspaceView'
import { localToday, monday } from './workspaceView'
import { officeCall, useOfficeFetch, announceOfficeChange } from './officeApi'
import { WorkspaceSchedulePreview } from './WorkspaceSchedulePreview'

export type AssignmentPreview={available:boolean;firstConflictDate:string|null;days:{date:string;office:boolean;available:boolean}[]}
export function WorkingModeCards({mode,onChange,privateOffice=false,disabled=false}:{mode:WorkMode;onChange:(mode:WorkMode)=>void;privateOffice?:boolean;disabled?:boolean}){
  return <div className="office-mode-cards" role="radiogroup" aria-label="Working mode">{([{value:'FULL_ONSITE',title:'Full Présentiel',hint:'Continuous office attendance',Icon:Building2},{value:'HYBRID',title:'Hybrid',hint:'Alternating office and remote weeks',Icon:Repeat2}] as const).map(({value,title,hint,Icon})=><label className={`office-mode-card ${mode===value?'selected':''} ${value==='HYBRID'&&privateOffice?'disabled':''}`} key={value}>
    <input type="radio" name="working-mode" value={value} checked={mode===value} disabled={disabled||(privateOffice&&value==='HYBRID')} onChange={()=>onChange(value)}/><Icon size={23}/><span><strong>{title}</strong><small>{hint}</small></span>{mode===value&&<Check size={17}/>}</label>)}</div>
}
export function WorkspaceAssignmentForm({apiFetch,direct,employees,workspaces,selectedWorkspace,selectedDate,initialAssignment,employeeId,onEmployeeChange,onSaved,linkReady=true,loading=false}:{
  apiFetch:ApiFetch;direct:boolean;employees:Pick<Employee,'id'|'name'|'canAssign'>[];workspaces:Workspace[];selectedWorkspace?:string;selectedDate?:string
  initialAssignment?:Assignment;employeeId:string;onEmployeeChange:(value:string)=>void;onSaved:()=>void;linkReady?:boolean;loading?:boolean
}){
  const api=useOfficeFetch(apiFetch)
  const [workspaceId,setWorkspace]=useState(selectedWorkspace || initialAssignment?.workspaceId || '')
  const [mode,setMode]=useState<WorkMode>(initialAssignment?.mode || 'FULL_ONSITE')
  const [startDate,setStart]=useState(selectedDate || localToday()),[endDate,setEnd]=useState(initialAssignment?.endDate || '')
  const [indefinite,setIndefinite]=useState(!initialAssignment?.endDate)
  const [referenceMonday,setMonday]=useState(initialAssignment?.referenceMonday || monday(selectedDate || localToday())),[officeWeek,setWeek]=useState(initialAssignment?.officeWeek || 'A')
  const [reason,setReason]=useState(''),[preview,setPreview]=useState<AssignmentPreview|null>(null),[previewKey,setPreviewKey]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  useEffect(()=>{if(initialAssignment){onEmployeeChange(String(initialAssignment.employeeId));setWorkspace(initialAssignment.workspaceId);setMode(initialAssignment.mode)}},[initialAssignment?.id])
  const effectiveEnd=indefinite?null:endDate || null
  const schedule={workspaceId,mode,startDate,endDate:effectiveEnd,referenceMonday:mode==='HYBRID'?referenceMonday:null,officeWeek:mode==='HYBRID'?officeWeek:null}
  const payload=direct?{...schedule,employeeId:Number(employeeId)}:{...schedule,reason}
  const key=JSON.stringify(direct?{...schedule,employeeId}:schedule)
  const eligible=workspaces.filter(w=>w.enabled&&w.assignable),privateOffice=workspaces.find(w=>w.id===workspaceId)?.kind==='office'
  const previewReady=preview&&key===previewKey
  const canPreview=eligible.some(w=>w.id===workspaceId)&&!!startDate&&(indefinite||!!endDate)&&(!direct||!!employeeId)&&(direct||linkReady)&&!loading
  async function showPreview(){if(!canPreview||busy)return;setBusy(true);setError('');try{const value=await officeCall(api.current,direct?'assignments/preview':'requests/preview',direct?{...schedule,employeeId:Number(employeeId)}:schedule);setPreview(value);setPreviewKey(key)}catch(e){setPreview(null);setError(e instanceof Error?e.message:'Preview failed')}finally{setBusy(false)}}
  async function save(){if(busy||!canPreview||!previewReady||(direct&&!preview.available))return;setBusy(true);setError('');try{await officeCall(api.current,direct?'assignments':'requests',payload);setPreview(null);setPreviewKey('');setReason('');onSaved();announceOfficeChange()}catch(e){setError(e instanceof Error?e.message:'Could not save')}finally{setBusy(false)}}
  return <form className="office-assignment-form office-workspace-form" onSubmit={e=>{e.preventDefault();void save()}}>
    <div className="office-section-header"><div><h2>{direct?'Assign or change a workspace':'Request a workspace change'}</h2><p>{direct?'Choose a person, a place and a working pattern.':'Propose a place and schedule for approval.'}</p></div><span className="office-form-icon"><MapPin size={23}/></span></div>
    {error&&<p className="office-alert" role="alert">{error}</p>}
    <fieldset disabled={busy||loading}><legend className="sr-only">Workspace assignment</legend>
      <section className="office-form-section"><h3><UserRound size={18}/>{direct?'Employee & Workspace':'Requested workspace'}</h3><div className="office-form-grid two-columns">
        {direct&&<label>Employee<select required value={employeeId} onChange={e=>onEmployeeChange(e.target.value)}><option value="">Choose employee</option>{employees.filter(e=>e.canAssign).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>}
        <label>Workspace<select required value={workspaceId} onChange={e=>{setWorkspace(e.target.value);if(workspaces.find(w=>w.id===e.target.value)?.kind==='office')setMode('FULL_ONSITE')}}><option value="">Choose workspace</option>{eligible.map(w=><option key={w.id} value={w.id}>{w.id}{w.kind==='office'?' · Private office':''}</option>)}</select></label>
      </div></section>
      <section className="office-form-section"><h3><Building2 size={18}/>Working mode</h3><WorkingModeCards mode={mode} onChange={setMode} privateOffice={privateOffice}/>{privateOffice&&<small>Private offices use Full Présentiel and require Admin assignment.</small>}</section>
      <section className="office-form-section"><h3><CalendarDays size={18}/>Schedule & Availability</h3><div className="office-form-grid two-columns">
        <label>Start date<input required type="date" value={startDate} onChange={e=>setStart(e.target.value)}/></label>
        <div><label className="office-inline-checkbox"><input type="checkbox" checked={indefinite} onChange={e=>setIndefinite(e.target.checked)}/>Indefinite assignment</label>{!indefinite&&<label>End date<input required type="date" min={startDate} value={endDate} onChange={e=>setEnd(e.target.value)}/></label>}</div>
        {mode==='HYBRID'&&<><label>Reference Monday<input required type="date" value={referenceMonday} onChange={e=>setMonday(e.target.value)}/></label><label>First office week<select value={officeWeek} onChange={e=>setWeek(e.target.value as 'A'|'B')}><option value="A">Week A · reference Monday</option><option value="B">Week B · following week</option></select></label></>}
      </div><p className="office-period-summary">{startDate || 'Select a start date'} – {effectiveEnd || (indefinite?'Indefinite':'Select an end date')}<span>Africa/Casablanca</span></p>
        {previewReady&&<><p className={preview.available?'office-notice':'office-alert'} role="status">{preview.available?'Schedule available. Rechecked when confirmed.':`Conflict from ${preview.firstConflictDate}. ${direct?'Choose another place or schedule.':'Approval requires the conflict to be resolved.'}`}</p><WorkspaceSchedulePreview days={preview.days.map(d=>({date:d.date,status:!d.available?'CONFLICT':d.office?'OFFICE':effectiveEnd&&d.date>effectiveEnd?'UNASSIGNED':'REMOTE'}))} continuousLocation={mode==='FULL_ONSITE'?workspaceId:undefined}/></>}
      </section>
      {!direct&&<section className="office-form-section"><label>Reason for the change<textarea required maxLength={4000} placeholder="Tell your approver why you want to change workspace." value={reason} onChange={e=>setReason(e.target.value)}/></label></section>}
      {!direct&&!linkReady&&!loading&&<p className="office-context-note" role="status">An employee profile must be linked to your account before you can submit a request. Contact Admin.</p>}
      <footer className="office-form-actions"><button type="button" className="office-secondary" disabled={busy||!canPreview} onClick={()=>void showPreview()}><SearchCheck size={17}/>Preview schedule & availability</button><button type="submit" className="office-primary" disabled={busy||!canPreview||!previewReady||(direct&&!preview.available)}>{busy?'Saving…':direct?'Confirm assignment':'Submit request'}</button></footer>
    </fieldset>
  </form>
}
