// Simplified from PLAN_SCALIAN-zone sécurisée (1)_page-0001.jpg.
// Coordinates retain the drawing's orientation; they are not survey dimensions.
export type WorkspaceDefinition = {
  id: string
  kind: "workstation" | "office"
  x: number
  y: number
  width: number
  height: number
  island?: string
}

export const workspaces: WorkspaceDefinition[] = []
let number = 1
const islands = [
  { island: "A", x: 30, y: 75, columns: 5 },
  { island: "B", x: 350, y: 75, columns: 5 },
  { island: "C", x: 670, y: 75, columns: 4 },
  { island: "D", x: 30, y: 230, columns: 5 },
  { island: "E", x: 350, y: 230, columns: 5 },
  { island: "F", x: 670, y: 230, columns: 4 },
  { island: "G", x: 30, y: 440, columns: 6 },
  { island: "H", x: 30, y: 595, columns: 6 },
]
for (const island of islands) {
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < island.columns; column++) {
      workspaces.push({
        id: `WS-${String(number++).padStart(3, "0")}`,
        kind: "workstation", island: island.island,
        x: island.x + column * 53, y: island.y + row * 48,
        width: 49, height: 44,
      })
    }
  }
}
workspaces.push(
  { id: "B.4", kind: "office", x: 20, y: 780, width: 145, height: 115 },
  { id: "B.3", kind: "office", x: 165, y: 780, width: 145, height: 115 },
  { id: "B.1", kind: "office", x: 20, y: 895, width: 145, height: 115 },
  { id: "B.2", kind: "office", x: 165, y: 895, width: 145, height: 115 },
  { id: "B.6", kind: "office", x: 620, y: 595, width: 130, height: 130 },
  { id: "B.5", kind: "office", x: 750, y: 595, width: 130, height: 130 },
  { id: "D.G", kind: "office", x: 750, y: 765, width: 130, height: 245 },
)

// Meeting rooms deliberately have no workstation configuration or assignability.
export const meetingRooms = [
  { id: "S.R3", name: "S.R3", capacity: 4, x: 620, y: 415, width: 130, height: 130 },
  { id: "S.R2", name: "S.R2", capacity: 4, x: 750, y: 415, width: 130, height: 130 },
  { id: "MR1", name: "Meeting Room 1", capacity: 14, x: 560, y: 765, width: 190, height: 245 },
]
