import type { Assignment } from './workspaceView'
import { useEffect, useRef, useState } from 'react'
import { Armchair, Building2, CalendarClock, MapPin, RefreshCw, Search, ZoomIn, ZoomOut, X } from 'lucide-react'
import type { AuthUser } from '../auth/authTypes'
import type { ApiFetch } from '../../shared/api/apiClient'
import { WorkspacePanel } from './WorkspacePanel'
import { MeetingRoomsPage } from './MeetingRoomsPage'
import { WorkspaceMap, OccupancyStatistics } from './WorkspaceMap'
import { OfficeMapDetails } from './OfficeMapDetails'
import { officeCall, useOfficeFetch, useOfficeRevision } from './officeApi'
import { localToday, shiftDate } from './workspaceView'
import { MEETING_START_TIMES } from './meetingView'
import type { MeetingAvailability, MeetingRoom as RoomConfiguration } from './meetingView'
import type { OfficeLayout, Workspace, MeetingRoom } from './officeTypes'
import type { Availability, MapFilter } from './officeMapView'
import { workspaceMapStatus, meetingMapStatus, matchesMapSpace, occupancyStatistics, mapZoom } from './officeMapView'

export function OfficeManagementPage({page,currentUser,apiFetch,onNavigate}:{page:string;currentUser:AuthUser;apiFetch:ApiFetch;onNavigate:(page:string)=>void}){
  const api=useOfficeFetch(apiFetch),revision=useOfficeRevision()
  const [layout,setLayout]=useState<OfficeLayout|null>(null),[roomConfigurations,setRoomConfigurations]=useState<RoomConfiguration[]>([])
  const [availability,setAvailability]=useState<Availability|null>(null),[roomCalendars,setRoomCalendars]=useState<Record<string,MeetingAvailability>>({})
  const [selectedDate,setDate]=useState(localToday),[selectedTime,setTime]=useState('10:00'),[week,setWeek]=useState(false)
  const [initialAssignment,setInitialAssignment]=useState<Assignment|undefined>()
  const [selectedId,setSelected]=useState<string|null>(null),[query,setQuery]=useState(''),[filter,setFilter]=useState<MapFilter>('all'),[zoom,setZoom]=useState(1)
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0),[managedEmployees,setManagedEmployees]=useState<number[]>([])
  const loadedLayout = useRef<{ revision: number; refresh: number } | null>(null)
  const mapPage = page === 'Office Map'
  const needsLayout = page !== 'Meeting Room Reservations'
  const roomIds = layout?.meetingRooms.map(room => room.id).join(',') ?? ''
  useEffect(()=>{
    if (!needsLayout) return
    // Workspace tabs can reuse a layout loaded by the map in this session.
    // Both authoritative Office changes and explicit retries invalidate it.
    if (!mapPage && loadedLayout.current?.revision === revision && loadedLayout.current.refresh === refresh) {
      setLoading(false)
      return
    }
    let active=true
    setLoading(true);setError('')
    Promise.all([officeCall(api.current,'layout'),mapPage ? officeCall(api.current,'meeting-rooms') : [],mapPage ? officeCall(api.current,'employees') : []]).then(([l,r,e])=>{
      if(active){
        loadedLayout.current = { revision, refresh }
        setLayout(l);setRoomConfigurations(r);setManagedEmployees(e.filter((item:{canAssign:boolean})=>item.canAssign).map((item:{id:number})=>item.id))
      }
    }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[api,mapPage,needsLayout,revision,refresh])
  const availabilityKey = JSON.stringify([mapPage,selectedDate,week,revision,refresh])
  const calendarKey = JSON.stringify([mapPage,roomIds,selectedDate,revision,refresh])
  const [previousAvailabilityKey,setPreviousAvailabilityKey] = useState(availabilityKey)
  const [previousCalendarKey,setPreviousCalendarKey] = useState(calendarKey)
  if (previousAvailabilityKey !== availabilityKey) {
    setPreviousAvailabilityKey(availabilityKey)
    setAvailability(null)
  }
  if (previousCalendarKey !== calendarKey) {
    setPreviousCalendarKey(calendarKey)
    setRoomCalendars({})
  }
  useEffect(()=>{
    if (!mapPage) return
    let active=true
    officeCall(api.current,`availability?date=${selectedDate}&week=${week}`).then(data=>{if(active)setAvailability(data)}).catch(e=>{if(active)setError(e.message)})
    return()=>{active=false}
  },[api,mapPage,selectedDate,week,revision,refresh])
  useEffect(()=>{
    if(!mapPage || !roomIds)return
    let active=true
    const ids = roomIds.split(',')
    Promise.allSettled(ids.map(id=>officeCall(api.current,`meeting-rooms/${encodeURIComponent(id)}/availability?date=${selectedDate}`))).then(results=>{
      if(!active)return
      const calendars:Record<string,MeetingAvailability>={}
      for(let i=0;i<results.length;i++){const result=results[i];if(result.status==='fulfilled')calendars[ids[i]]=result.value;else setError('Some meeting-room availability could not be loaded. Please refresh.')}
      setRoomCalendars(calendars)
    })
    return()=>{active=false}
  },[api,mapPage,roomIds,selectedDate,revision,refresh])
  const mapLayout=layout?{...layout,meetingRooms:layout.meetingRooms.map(def=>{
    const room=roomConfigurations.find(r=>r.id===def.id)
    return {...def,name:room?.name || def.name,capacity:room?.capacity || def.capacity}
  })}:null
  const selectedWorkspace=layout?.workspaces.find(w=>w.id===selectedId),selectedRoom=mapLayout?.meetingRooms.find(r=>r.id===selectedId)
  const status=(space:Workspace|MeetingRoom)=>'capacity' in space?meetingMapStatus(roomCalendars[space.id],selectedTime):workspaceMapStatus(space,availability?.[space.id])
  const matches=(space:Workspace|MeetingRoom)=>matchesMapSpace(space,status(space),query,filter)
  const matching=mapLayout?[...mapLayout.workspaces,...mapLayout.meetingRooms].filter(matches).length:0
  const counts=occupancyStatistics(layout?.workspaces || [],availability)
  return <section className="office-management" aria-labelledby="office-title">
    <header className="office-heading"><div><p className="office-eyebrow"><MapPin size={15}/> SCALIAN CASABLANCA · R+1</p><h1 id="office-title">{page}</h1><p className="office-subtitle">Your spaces. Your people. One clear view.</p></div><span className="office-signed-in">Signed in as <strong>{currentUser.name}</strong></span></header>
    <nav className="office-tabs" aria-label="Office Management">
      {[{name:'Office Map',Icon:MapPin},{name:'Workstation Assignments',Icon:Armchair},{name:'Meeting Room Reservations',Icon:CalendarClock},{name:'My Workspace',Icon:Building2},{name:'Workspace Requests',Icon:CalendarClock}]
        .filter(tab=>tab.name!=='Workstation Assignments'||['Admin','Inventory Manager'].includes(currentUser.role)).map(({name,Icon})=><button key={name} type="button" aria-current={page===name?'page':undefined} onClick={()=>onNavigate(name)}><Icon size={17}/>{name}</button>)}
    </nav>
    {error&&<div className="office-alert" role="alert">{error}<button disabled={loading} onClick={()=>setRefresh(r=>r+1)}>Retry</button></div>}
    {page==='Meeting Room Reservations'?<MeetingRoomsPage key={selectedRoom?.id || 'rooms'} apiFetch={apiFetch} currentUser={currentUser} initialRoomId={selectedRoom?.id} initialDate={selectedDate}/>:!mapPage?<WorkspacePanel key={`${page}-${selectedId || 'none'}`} selectedDate={selectedDate} onNavigate={onNavigate} page={page} apiFetch={apiFetch} currentUser={currentUser} workspaces={layout?.workspaces || []} selectedWorkspace={selectedWorkspace?.id} initialAssignment={initialAssignment}/>:<>
      <div className="office-datebar"><div className="office-date-controls"><button className="office-plain-button" aria-label={week?'Previous week':'Previous day'} onClick={()=>setDate(d=>shiftDate(d,week?-7:-1))}>Previous</button><label className="sr-only" htmlFor="office-map-date">Availability date</label><input id="office-map-date" type="date" value={selectedDate} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/><button className="office-plain-button" aria-label={week?'Next week':'Next day'} onClick={()=>setDate(d=>shiftDate(d,week?7:1))}>Next</button><label className="office-week-toggle"><input type="checkbox" checked={week} onChange={e=>setWeek(e.target.checked)}/> Seven-day view</label></div>
        <label className="office-search"><Search size={18}/><input aria-label="Search workstations and rooms" placeholder="Find WS-001, B.1, S.R2…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="Clear search" onClick={()=>setQuery('')}><X size={15}/></button>}</label>
      </div>
      <div className="office-map-layout"><div className="office-map-card">
        <div className="office-map-toolbar"><div className="office-filter-chips" aria-label="Filter spaces">{([{id:'all',label:'All spaces'},{id:'available',label:'Available'},{id:'occupied',label:'Occupied'},{id:'meeting',label:'Meeting rooms'}] as const).map(item=><button key={item.id} aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}>{item.label}</button>)}</div>
          <div className="office-map-tools"><button className="office-icon" aria-label="Zoom out" disabled={zoom<=.7} onClick={()=>setZoom(v=>mapZoom(v-.2))}><ZoomOut size={17}/></button><button className="office-zoom-reset" aria-label="Reset zoom" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button><button className="office-icon" aria-label="Zoom in" disabled={zoom>=2} onClick={()=>setZoom(v=>mapZoom(v+.2))}><ZoomIn size={17}/></button><button className="office-icon" aria-label="Refresh office availability" disabled={loading} onClick={()=>setRefresh(r=>r+1)}><RefreshCw size={17}/></button><button className="office-icon" aria-label="Clear map selection" disabled={!selectedId} onClick={()=>setSelected(null)}><X size={17}/></button></div>
        </div>
        <div className="office-map-caption"><span><strong>Scalian Casablanca — R+1</strong></span><label>Meeting rooms at <select aria-label="Meeting room availability time" value={selectedTime} onChange={e=>setTime(e.target.value)}>{MEETING_START_TIMES.map(t=><option key={t}>{t}</option>)}</select><small>Africa/Casablanca</small></label></div>
        {loading&&!mapLayout&&<p className="office-loading" role="status">Loading office map…</p>}
        {!loading&&!mapLayout&&<p className="office-loading">Map unavailable. Retry to load your office.</p>}
        {mapLayout&&<div className="office-map-scroll" tabIndex={0} aria-label="Scrollable office floor plan"><WorkspaceMap layout={mapLayout} selectedId={selectedId} zoom={zoom} status={status} matches={matches} onSelect={id=>{setSelected(id);setInitialAssignment(undefined)}}/></div>}
        {(query||filter!=='all')&&<p className="office-filter-result" role="status">{matching} matching spaces highlighted.{!matching?' Try another search or filter.':' Other spaces stay visible for orientation.'}</p>}
        <footer className="office-map-footer"><div className="office-map-legend"><span className="available">Available</span><span className="occupied">Occupied</span><span className="partial">Part-week</span><span className="selected">Selected</span><span className="blocked">Unavailable</span></div><span>{week?'Desks: seven days from selected date':'Desks: selected date'} · Rooms: selected half-hour</span></footer>
      </div>
        <aside className="office-map-sidebar"><OccupancyStatistics counts={counts} week={week}/><OfficeMapDetails key={selectedId || 'empty'} workspace={selectedWorkspace} room={selectedRoom} availability={availability} meeting={selectedRoom?roomCalendars[selectedRoom.id]:undefined} selectedDate={selectedDate} selectedTime={selectedTime} week={week} currentUser={currentUser} apiFetch={apiFetch} onNavigate={onNavigate} onClear={()=>setSelected(null)} onConfigured={()=>setRefresh(r=>r+1)} onEditAssignment={assignment=>{setInitialAssignment(assignment);onNavigate('Workstation Assignments')}} managedEmployees={managedEmployees}/></aside>
      </div>
    </>}
  </section>
}
