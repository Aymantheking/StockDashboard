import { useState } from 'react'
import type { ReactNode } from 'react'
import { Inbox, Loader2, Search, FilterX } from 'lucide-react'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { FilterButton } from '../../shared/components/FilterButton'
import { Pagination } from '../../shared/components/Pagination'
import { getPageItems } from '../../shared/hooks/usePagination'

const requestStatusLabels:Record<string,string>={PENDING:'Pending',APPROVED:'Approved',REJECTED:'Rejected',CANCELLED:'Cancelled'}
export function RequestStatus({status}:{status:string}){return <StatusBadge status={requestStatusLabels[status] || status} className={`office-request-status ${status.toLowerCase()}`}/>}
export function OfficeEmptyState({title,description}:{title:string;description:string}){
  return <div className="office-empty-state"><span><Inbox size={25}/></span><h3>{title}</h3><p>{description}</p></div>
}
export function OfficeLoading({label='Loading requests…'}:{label?:string}){return <p role="status" className="office-busy"><Loader2 className="animate-spin" size={18}/>{label}</p>}
export type RequestColumn<T>={key:string;label:string;render:(row:T)=>ReactNode}
export function OfficeRequestTable<T extends {id:number;status:string}>({rows,columns,title,description,loading=false,searchText,searchLabel='Search requests',extraFilters,actions,rowPrefix}:{
  rows:T[];columns:RequestColumn<T>[];title:string;description:string;loading?:boolean
  searchText?:(row:T)=>string;searchLabel?:string;extraFilters?:ReactNode;actions:(row:T)=>ReactNode;rowPrefix:string
}){
  const [query,setQuery]=useState(''),[status,setStatus]=useState('ALL'),[filtersOpen,setFiltersOpen]=useState(false),[page,setPage]=useState(1)
  const [previousRowCount, setPreviousRowCount] = useState(rows.length)
  if (rows.length !== previousRowCount) { setPreviousRowCount(rows.length); setPage(1) }
  const filtered=rows.filter(r=>(status==='ALL'||r.status===status)&&(!query||!searchText||searchText(r).toLowerCase().includes(query.trim().toLowerCase())))
  const result=getPageItems(filtered,page)
  const pending=rows.filter(r=>r.status==='PENDING').length
  return <section className="office-request-card">
    <div className="office-section-header"><div><h2>{title}</h2><p>{description}</p></div><span className="office-count-pill">{pending} pending</span></div>
    <div className="office-request-toolbar">
      {searchText&&<label className="office-request-search"><Search size={17}/><input type="search" aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label>}
      <FilterButton activeCount={status==='ALL'?0:1} onClick={()=>setFiltersOpen(v=>!v)}/>{extraFilters}
      {(query||status!=='ALL')&&<button className="office-secondary" onClick={()=>{setQuery('');setStatus('ALL');setPage(1)}}><FilterX size={15}/>Clear filters</button>}
    </div>
    {filtersOpen&&<div className="office-status-filters" aria-label="Request status filters">{['ALL','PENDING','APPROVED','REJECTED','CANCELLED'].map(s=><button key={s} aria-pressed={status===s} onClick={()=>{setStatus(s);setPage(1)}}>{s==='ALL'?'All requests':requestStatusLabels[s]}</button>)}</div>}
    {loading?<OfficeLoading/>:result.total===0?<OfficeEmptyState title={query||status!=='ALL'?'No matching requests':'No requests yet'} description={query||status!=='ALL'?'Try another search or status filter.':'Requests will appear here when they are submitted.'}/>:<>
      <div className="office-table-scroll"><table className="w-full border-collapse office-request-table"><thead><tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">{columns.map(c=><th className="text-left px-4 py-3" key={c.key}>{c.label}</th>)}<th className="text-right px-4 py-3">Actions</th></tr></thead>
        <tbody>{result.items.map(row=><tr key={row.id} id={`${rowPrefix}-${row.id}`} className="border-b border-gray-100 transition hover:bg-gray-50">{columns.map(c=><td key={c.key} className="px-4 py-3">{c.render(row)}</td>)}<td className="px-4 py-3"><div className="office-row-actions">{actions(row)}</div></td></tr>)}</tbody>
      </table></div><Pagination page={result.page} totalPages={result.totalPages} start={result.start} end={result.end} total={result.total} onPageChange={setPage}/>
    </>}
  </section>
}
