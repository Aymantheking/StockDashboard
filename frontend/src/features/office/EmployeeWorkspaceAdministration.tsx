import { useEffect, useState } from 'react'
import type { ApiFetch } from '../../shared/api/apiClient'
import { announceOfficeChange, officeCall, useOfficeFetch, useOfficeRevision } from './officeApi'
import type { Employee } from './workspaceView'
export function EmployeeWorkspaceAdministration({employeeId,apiFetch,onSaved}:{employeeId:number;apiFetch:ApiFetch;onSaved?:()=>void}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision()
  const [employee,setEmployee]=useState<Employee|null>(null),[managers,setManagers]=useState<{id:number;name:string}[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false)
  useEffect(()=>{let active=true;Promise.all([officeCall(api.current,'employees'),officeCall(api.current,'managers')]).then(([employees,items])=>{if(active){setEmployee(employees.find((e:Employee)=>e.id===employeeId)||null);setManagers(items)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[api,employeeId,revision])
  async function update(managerId:number|null){setBusy(true);setError('');setSaved(false);try{await officeCall(api.current,`employees/${employeeId}/manager`,{managerId},'PATCH');setSaved(true);announceOfficeChange();onSaved?.()}catch(e){setError(e instanceof Error?e.message:'Could not change responsible Manager')}finally{setBusy(false)}}
  return <section className="employee-workspace-administration"><h3>Reporting relationship</h3>{error&&<p role="alert">{error}</p>}{employee?<label>Responsible Manager<select disabled={busy} value={employee.responsibleManagerId || ''} onChange={e=>void update(e.target.value?Number(e.target.value):null)}><option value="">None · route requests to Admin</option>{managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>:<p>Loading reporting relationship…</p>}{saved&&<p role="status">Responsible Manager updated.</p>}</section>
}
