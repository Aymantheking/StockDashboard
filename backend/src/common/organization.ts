// Shared organization identifiers, independent of entity loading order.
export enum Division {
  Division1 = "Division 1",
  Division2 = "Division 2",
  Division3 = "Division 3",
  Division4 = "Division 4",
  Admin = "Admin",
}

export enum CollaboratorGroup {
  Group1 = "Group 1",
  Group2 = "Group 2",
  Group3 = "Group 3",
  Group4 = "Group 4",
}

export const inventoryDivisions: Division[] = Object.values(Division).filter(
  division => division !== Division.Admin
)
