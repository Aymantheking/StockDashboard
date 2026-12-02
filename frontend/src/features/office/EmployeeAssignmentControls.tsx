import { useEffect, useState } from 'react'
import type { ApiFetch } from '../../shared/api/apiClient'
import type { AuthUser } from '../auth/authTypes'
import type { Profile, Assignment } from './workspaceView'
import type { Workspace } from './officeTypes'
import { ConfirmModal } from '../../shared/components/ConfirmModal'
import { officeCall, useOfficeFetch, announceOfficeChange } from './officeApi'
import { WorkspaceAssignmentForm } from './WorkspaceAssignmentForm'
export function EmployeeAssignmentControls({profile,apiFetch,currentUser}:{profile:Profile;apiFetch:ApiFetch;currentUser:AuthUser}){
  const api=useOfficeFetch(apiFetch),[workspaces,setWorkspaces]=useState<Workspace[]>([]),[editing,setEditing]=useState<Assignment|undefined>(),[employeeId,setEmployee]=useState(String(profile.employee.id))
  const [cancel,setCancel]=useState<Assignment|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  useEffect(()=>{let active=true;officeCall(api.current,'layout').then(l=>{if(active)setWorkspaces(l.workspaces)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api])
  const eligible=workspaces.filter(w=>currentUser.role==='Admin'||w.kind==='workstation')
  async function cancelAssignment(a:Assignment){setCancel(null);if(busy)return;setBusy(true);setError('');try{await officeCall(api.current,`assignments/${a.id}/cancel`,{},'PATCH');setNotice('Assignment cancelled.');announceOfficeChange()}catch(e){setError(e instanceof Error?e.message:'Could not cancel assignment')}finally{setBusy(false)}}
  return <details className="employee-assignment-controls"><summary>Manage workspace assignments</summary>
    {error&&<p role="alert" className="office-alert">{error}</p>}{notice&&<p role="status" className="office-notice">{notice}</p>}
    {[...(profile.current?[profile.current]:[]),...profile.upcoming].map(a=><article className="space-assignment" key={a.id}><strong>{a.workspaceId}</strong><small>{a.startDate} – {a.endDate || 'Indefinite'}</small><div className="office-actions"><button className="office-secondary" onClick={()=>{setEmployee(String(a.employeeId));setEditing(a)}}>Edit / reassign</button>{(currentUser.role==='Admin'||workspaces.find(w=>w.id===a.workspaceId)?.kind==='workstation')&&<button disabled={busy} onClick={()=>setCancel(a)}>Cancel assignment</button>}</div></article>)}
    <WorkspaceAssignmentForm key={editing?.id || 'new'} apiFetch={apiFetch} direct employees={[{id:profile.employee.id,name:profile.employee.name,canAssign:profile.canAssign}]} employeeId={employeeId} onEmployeeChange={setEmployee} workspaces={eligible} initialAssignment={editing} onSaved={()=>{setNotice('Assignment updated.');setEditing(undefined)}}/>
    {cancel&&<ConfirmModal title="Cancel workspace assignment?" message={`${cancel.workspaceId} will no longer be occupied by this assignment. History is retained.`} confirmLabel="Cancel assignment" onClose={()=>setCancel(null)} onConfirm={()=>void cancelAssignment(cancel)}/>}
  </details>
}
