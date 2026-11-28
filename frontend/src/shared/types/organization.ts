export type Division =
  | "Division 1"
  | "Division 2"
  | "Division 3"
  | "Division 4"
  | "Admin"

export type CollaboratorGroup =
  | "Group 1"
  | "Group 2"
  | "Group 3"
  | "Group 4"

export type InventoryDivision = Exclude<Division, "Admin">
