import { useId } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import type { OfficeLayout, Workspace, MeetingRoom } from './officeTypes'
import type { MapStatus } from './officeMapView'
import { statusLabels } from './officeMapView'

type Space=Workspace|MeetingRoom
type Props={layout:OfficeLayout;selectedId:string|null;zoom:number;status:(space:Space)=>MapStatus;matches:(space:Space)=>boolean;onSelect:(id:string)=>void}
const colors={available:['#d8f4e8','#35a37a'],occupied:['#d9cdf1','#8d72d4'],partial:['#d9cdf1','#8d72d4'],blocked:['#e6e8ec','#b4bac4'],unknown:['#f0f2f5','#b4bac4']}
function activation(event:KeyboardEvent<SVGGElement>,select:()=>void){if(event.key==='Enter'||event.key===' '){event.preventDefault();select()}}
function Chair({x,y,occupied=false}:{x:number;y:number;occupied?:boolean}){
  return <g aria-hidden="true"><rect x={x-6} y={y+4} width="12" height="4" rx="2" fill="#4a5365"/><circle cx={x} cy={y} r="5.5" fill="#5b6577"/>{occupied&&<><ellipse cx={x} cy={y} rx="5" ry="3.5" fill="#8d72d4"/><circle cx={x} cy={y-1} r="2.5" fill="#f2c9a5"/></>}</g>
}
export function WorkspaceMap({layout,selectedId,zoom,status,matches,onSelect}:Props){
  const uid=useId().replace(/:/g,'')
  const defs={carpet:`${uid}-carpet`,glass:`${uid}-glass`,shadow:`${uid}-shadow`,hatch:`${uid}-hatch`}
  const furniture=(space:Space)=>{
    const meeting='capacity' in space,big=space.height>150,cx=space.width/2
    if(meeting){
      if(big)return <g aria-hidden="true">
        <rect x={cx-29} y="28" width="58" height="128" rx="15" fill="#cfae84" stroke="#b99568"/>
        {[...Array(6)].map((_,i)=><g key={i}><Chair x={cx-39} y={40+i*21}/><Chair x={cx+39} y={40+i*21}/></g>)}
        <Chair x={cx} y={17}/><Chair x={cx} y={169}/><rect x={cx-28} y="8" width="56" height="5" rx="2" fill="#2b3342"/>
      </g>
      return <g aria-hidden="true"><rect x={cx-27} y="32" width="54" height="31" rx="10" fill="#cfae84" stroke="#b99568"/>
        {[-14,14].map(dx=><g key={dx}><Chair x={cx+dx} y={21}/><Chair x={cx+dx} y={74}/></g>)}
        <rect x={cx-21} y="8" width="42" height="4" rx="2" fill="#2b3342"/>
      </g>
    }
    return <g aria-hidden="true"><rect x={cx-(big?33:28)} y="19" width={big?66:56} height="25" rx="5" fill="#d8c1a1" stroke="#b99568"/>
      <rect x={cx-13} y="23" width="26" height="6" rx="2" fill="#2b3342"/><path d={`M${cx} 29 v6 m-7 0 h14`} stroke="#697387"/>
      <Chair x={cx} y={57}/>
      {big&&<><circle cx={cx} cy="130" r="24" fill="#cfae84" stroke="#b99568"/>{[[0,-34],[0,34],[-34,0],[34,0]].map(([dx,dy],i)=><Chair key={i} x={cx+dx} y={130+dy}/>)}</>}
    </g>
  }
  return <svg className="office-map refined-floor-map" viewBox="0 0 900 1060" style={{width:`${zoom*100}%`,minWidth:`${zoom*680}px`}} role="group" aria-label="Scalian office floor: 80 workstations, seven private offices, three meeting rooms">
    <defs>
      <pattern id={defs.carpet} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#eef1f5"/><path d="M0 8L8 0" stroke="#e3e8ee" strokeWidth=".6"/></pattern>
      <pattern id={defs.hatch} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f8f9fb"/><path d="M0 6L6 0" stroke="#e3e8ee" strokeWidth=".6"/></pattern>
      <linearGradient id={defs.glass} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#cfeaff" stopOpacity=".65"/><stop offset="1" stopColor="white" stopOpacity=".15"/></linearGradient>
      <filter id={defs.shadow} x="-25%" y="-25%" width="150%" height="165%"><feDropShadow dx="0" dy="2" stdDeviation="1.6" floodColor="#1b2330" floodOpacity=".1"/></filter>
    </defs>
    <rect x="10" y="15" width="880" height="1010" rx="16" fill="#fbfcfd" stroke="#cbd3dd" strokeWidth="3"/>
    <rect x="20" y="58" width="860" height="300" rx="12" fill={`url(#${defs.carpet})`}/>
    <rect x="20" y="415" width="340" height="300" rx="12" fill={`url(#${defs.carpet})`}/>
    <path d="M475 395 V1023 M320 1040 H880 M605 568 H880 M535 745 H880" stroke={`url(#${defs.hatch})`} strokeWidth="35" fill="none"/>
    {[{y:75,h:225},{y:440,h:240},{y:795,h:185}].map(w=><rect key={w.y} x="6" y={w.y} width="8" height={w.h} rx="3" fill={`url(#${defs.glass})`} stroke="#7fb4e6"/>) }
    <text x="30" y="43" className="office-map-zone">OPEN SPACE · 80 WORKSTATIONS</text>
    <text x="475" y="875" transform="rotate(-90 475 875)" className="office-map-corridor">CIRCULATION</text>
    {layout.workspaces.map(w=>{
      const state=status(w),selected=selectedId===w.id,[fill,stroke]=colors[state]
      const occupied=state==='occupied'||state==='partial'
      const upper=w.kind==='workstation'&&w.y===Math.min(...layout.workspaces.filter(d=>d.island===w.island).map(d=>d.y))
      const label=`${w.id}, ${w.kind==='office'?'private office':'workstation'}, ${statusLabels[state]}`
      return <g key={w.id} data-space-id={w.id} className={`office-space refined-space ${selected?'selected':''} ${state}`} role="button" tabIndex={0} aria-label={label} aria-pressed={selected}
        onClick={()=>onSelect(w.id)} onKeyDown={e=>activation(e,()=>onSelect(w.id))} transform={`translate(${w.x} ${w.y})`} opacity={matches(w)?1:.16}>
        <title>{label}</title><rect className="space-hitbox" width={w.width} height={w.height} rx="7" fill="transparent" stroke={selected?'#2a1f6b':'transparent'} strokeWidth="2.5"/>
        {w.kind==='workstation'?<>
          <g aria-hidden="true"><Chair x={w.width/2} y={upper?7:34} occupied={occupied}/>
            <rect className="desk-surface" x="3" y={upper?18:1} width={w.width-6} height="23" rx="5" fill={fill} stroke={selected?'#2a1f6b':stroke} strokeWidth={selected?2.5:1.3} strokeDasharray={state==='partial'?'3 2':undefined} filter={`url(#${defs.shadow})`}/>
            <rect x={w.width/2-8} y={upper?35:4} width="16" height="3.5" rx="1.2" fill="#2b3342"/>
            <text x={w.width/2} y={upper?30:20} textAnchor="middle" className="refined-desk-label">{w.id.slice(3)}</text>
          </g>
        </>:<>
          <rect className="room-boundary" width={w.width} height={w.height} rx="7" fill={fill} stroke={selected?'#2a1f6b':stroke} strokeWidth={selected?3:1.5}/>
          <rect x="3" y="3" width={w.width-6} height={w.height-6} rx="6" fill={`url(#${defs.glass})`} opacity=".4" pointerEvents="none"/>
          {furniture(w)}
          <text x={w.width/2} y={w.height-35} textAnchor="middle" className="refined-room-label">{w.id}</text>
          <text x={w.width/2} y={w.height-17} textAnchor="middle" className="refined-room-meta">{statusLabels[state]}</text>
        </>}
      </g>
    })}
    {layout.meetingRooms.map(room=>{
      const state=status(room),selected=selectedId===room.id,[fill,stroke]=colors[state]
      return <g key={room.id} data-space-id={room.id} className={`office-space refined-space ${selected?'selected':''} ${state}`} role="button" tabIndex={0} aria-pressed={selected}
        aria-label={`${room.name}, meeting room, ${room.capacity} people, ${statusLabels[state]}`} transform={`translate(${room.x} ${room.y})`} opacity={matches(room)?1:.16}
        onClick={()=>onSelect(room.id)} onKeyDown={e=>activation(e,()=>onSelect(room.id))}>
        <title>{`${room.name} - ${room.capacity} people - ${statusLabels[state]}`}</title>
        <rect className="room-boundary" width={room.width} height={room.height} rx="7" fill={fill} stroke={selected?'#2a1f6b':stroke} strokeWidth={selected?3:1.5}/>
        <rect x="3" y="3" width={room.width-6} height={room.height-6} rx="6" fill={`url(#${defs.glass})`} opacity=".4" pointerEvents="none"/>
        {furniture(room)}
        <text x={room.width/2} y={room.height-34} textAnchor="middle" className="refined-room-label">{room.name==='Meeting Room 1'?'Meeting Room 1':room.name}</text>
        <text x={room.width/2} y={room.height-16} textAnchor="middle" className="refined-room-meta">{room.capacity} people · {state==='unknown'?'Loading':state==='occupied'?'Occupied':state==='blocked'?'Unavailable':'Available'}</text>
      </g>
    })}
    <path d="M450 1029 l-12 16 h24z" fill="#2a1f6b"/><text x="477" y="1044" className="office-map-zone">ENTRANCE</text>
  </svg>
}
export function OccupancyStatistics({counts,week}:{counts:ReturnType<typeof import('./officeMapView').occupancyStatistics>;week:boolean}){
  return <section className="office-occupancy" aria-label="Workstation occupancy"><p className="office-eyebrow">OPEN SPACE</p><h2>Desk occupancy</h2>
    {counts?<><div className="occupancy-counts"><div><strong>{counts.available}</strong><span>Available</span></div><div><strong>{counts.occupied}</strong><span>Occupied{week?' in period':''}</span></div><div><strong>{counts.blocked}</strong><span>Unavailable</span></div></div>
      <div className="occupancy-meter" role="progressbar" aria-label="Desk occupancy percentage" aria-valuenow={counts.percentage} aria-valuemin={0} aria-valuemax={100}><span style={{'--occupancy':`${counts.percentage}%`} as CSSProperties}/></div>
      <p><strong>{counts.percentage}%</strong> desk occupancy · {counts.total} desks</p>{week&&<p>{counts.partial} desks occupied for part of the selected seven days.</p>}
    </>:<p role="status">Loading occupancy…</p>}
    <small>Private offices and meeting rooms are counted separately.</small>
  </section>
}
