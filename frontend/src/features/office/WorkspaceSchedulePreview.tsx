import { calendarWeeks } from './officeMapView'
import type { AttendanceDay } from './officeMapView'
const names={OFFICE:'Office',REMOTE:'Remote',UNASSIGNED:'Outside assignment',CONFLICT:'Conflict'}
export function WorkspaceSchedulePreview({days,continuousLocation}:{days:AttendanceDay[];continuousLocation?:string}){
  const weeks=calendarWeeks(days)
  return <section className={`workspace-schedule ${continuousLocation?'continuous':''}`} aria-label="Four-week attendance calendar">
    <div className="schedule-caption"><h4>Attendance preview</h4><span>Africa/Casablanca</span></div>
    {continuousLocation&&<p className="schedule-continuous"><strong>{continuousLocation}</strong> · Full présentiel throughout the effective assignment period</p>}
    <div className="schedule-scroll"><div className="schedule-calendar">
      <div className="schedule-daynames"><span>Week of</span>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=><span key={name}>{name}</span>)}</div>
      {weeks.map(w=><div className="schedule-week" key={w.monday}><span className="schedule-week-label">{new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short'}).format(new Date(w.monday))}</span>
        {w.days.map((d,i)=>d?<span key={d.date} className={`schedule-date ${d.status.toLowerCase()}`} title={`${d.date} · ${names[d.status]}${d.workspaceId?` · ${d.workspaceId}`:''}`}>
          <time dateTime={d.date}>{Number(d.date.slice(-2))}</time><small>{names[d.status]}</small>
        </span>:<span className="schedule-date empty" key={`empty-${i}`} aria-hidden="true"/>)}
      </div>)}
    </div></div>
    <div className="schedule-legend"><span className="office">Office</span><span className="remote">Remote</span><span className="unassigned">Outside assignment</span></div>
  </section>
}
