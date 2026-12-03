const divisionValues = ["Division 1", "Division 2", "Division 3", "Division 4", "Admin"] as const
const groupValues = ["Group 1", "Group 2", "Group 3", "Group 4"] as const

export type Division = typeof divisionValues[number]
export type CollaboratorGroup = typeof groupValues[number]
export type InventoryDivision = Exclude<Division, "Admin">
export const divisions: readonly Division[] = Object.freeze([...divisionValues])
export const collaboratorGroups: readonly CollaboratorGroup[] = Object.freeze([...groupValues])
