export type Workspace = {
  id: string
  kind: "workstation" | "office"
  x: number
  y: number
  width: number
  height: number
  island?: string
  enabled: boolean
  assignable: boolean
  version: number
}

export type MeetingRoom = {
  id: string
  name: string
  capacity: number
  x: number
  y: number
  width: number
  height: number
}

export type OfficeLayout = {
  floor: string
  workspaces: Workspace[]
  meetingRooms: MeetingRoom[]
}
