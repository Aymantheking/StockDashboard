import type { AuthUser } from "../features/auth/authTypes"

export const appPages = [
  "Dashboard",
  "Inventory",
  "Reservations",
  "Requests",
  "My Requests",
  "Collaborators",
  "Suppliers",
  "Purchase",
  "Analytics",
  "Settings",
  "Office Map",
  "Workstation Assignments",
  "Meeting Room Reservations",
  "My Workspace",
  "Workspace Requests",
] as const

export type AppPage = (typeof appPages)[number]

function getExistingVisiblePages(user: AuthUser): string[] {
  if (user.role === "Collaborator") {
    return ["Inventory", "My Requests"]
  }

  if (user.role === "Admin") {
    return [
      "Dashboard",
      "Inventory",
      "Reservations",
      "Collaborators",
      "Suppliers",
      "Analytics",
      "Requests",
      "Purchase",
      "Settings",
    ]
  }

  if (user.role === "Inventory Manager") {
    return [
      "Dashboard",
      "Inventory",
      "Reservations",
      "Collaborators",
      "Suppliers",
      "Analytics",
      "Requests",
      "Purchase",
    ]
  }

  return ["Dashboard", "Inventory", "Reservations", "Analytics"]
}

export const officePages = ["Office Map", "Workstation Assignments", "Meeting Room Reservations", "My Workspace", "Workspace Requests"]

export function getVisiblePages(user: AuthUser): string[] {
  return [...getExistingVisiblePages(user), ...officePages.filter(page => page !== "Workstation Assignments" || ["Admin", "Inventory Manager"].includes(user.role))]
}
