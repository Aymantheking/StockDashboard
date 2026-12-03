import "reflect-metadata"
import { randomBytes } from "node:crypto"
import * as bcrypt from "bcryptjs"
import dataSource from "../database/data-source"
import { emailKey } from "../common/email-identity"
import { Collaborator, CollaboratorGroup, Division } from "../modules/collaborators/collaborator.entity"
import { EmailVerificationStatus, User, UserRole } from "../modules/users/user.entity"

type Demo = { name: string; email: string; role: UserRole; title: string; division: Division; group: CollaboratorGroup; manager?: string }
const managers = [
  { name: "Nadia El Idrissi", email: "nadia.elidrissi@scalian.com", title: "HR Manager", division: Division.Division4 },
  { name: "Youssef Amrani", email: "youssef.amrani@scalian.com", title: "Division 1 Manager", division: Division.Division1 },
  { name: "Salma Benjelloun", email: "salma.benjelloun@scalian.com", title: "Division 2 Manager", division: Division.Division2 },
  { name: "Omar Alaoui", email: "omar.alaoui@scalian.com", title: "Division 3 Manager", division: Division.Division3 },
]
const admins = [
  ["Karim Tazi", "karim.tazi@scalian.com", "DG"],
  ["Imane Berrada", "imane.berrada@scalian.com", "Administrative Assistant"],
  ["Hamza Chraibi", "hamza.chraibi@scalian.com", "IT Administrator"],
] as const
const names = [
  ["Aya", "Fassi"], ["Mehdi", "Naciri"], ["Lina", "Tahiri"], ["Sami", "Bennani"], ["Meryem", "Kabbaj"],
  ["Rachid", "Mansouri"], ["Ines", "Zahraoui"], ["Adil", "Bouzid"], ["Hajar", "El Khatib"], ["Anas", "Mouline"],
  ["Sara", "Lahlou"], ["Walid", "Ait Ali"], ["Nour", "Chakir"], ["Bilal", "Rami"], ["Hind", "Karam"],
  ["Yassin", "Berrada"], ["Khadija", "Mernissi"], ["Reda", "Ouazzani"], ["Sanaa", "Fikri"], ["Taha", "Jabri"],
] as const

function password() { return `Demo-${randomBytes(18).toString("base64url")}` }
function email(name: string) { return `${name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "")}@scalian.com` }

async function main() {
  await dataSource.initialize()
  const credentials: string[] = ["# Generated demo credentials — local use only", "# Existing accounts are never included.", ""]
  try {
    await dataSource.transaction(async m => {
      const accountByEmail = new Map((await m.find(User)).map(u => [emailKey(u.email), u]))
      const profileByEmail = new Map((await m.find(Collaborator)).map(c => [emailKey(c.email), c]))
      const created: Demo[] = [
        ...admins.map(([name, _email, title]) => ({ name, email: _email, role: UserRole.Admin, title, division: Division.Admin, group: CollaboratorGroup.Group1 })),
        ...managers.map(x => ({ ...x, role: UserRole.InventoryManager, group: CollaboratorGroup.Group1 })),
      ]
      managers.forEach((manager, i) => names.slice(i * 5, i * 5 + 5).forEach(([first, last], j) => created.push({ name: `${first} ${last}`, email: email(`${first}.${last}`), role: j < 3 ? UserRole.Collaborator : UserRole.Collaborator, title: "Collaborator", division: manager.division, group: (j % 4 === 0 ? CollaboratorGroup.Group1 : CollaboratorGroup.Group2), manager: manager.email })))
      created.push({ name: "Thomas Viewer", email: "thomas.viewer@scalian.com", role: UserRole.Viewer, title: "Read-only Viewer", division: Division.Division1, group: CollaboratorGroup.Group3, manager: managers[1].email })
      created.push({ name: "Leila Viewer", email: "leila.viewer@scalian.com", role: UserRole.Viewer, title: "Read-only Viewer", division: Division.Division2, group: CollaboratorGroup.Group3, manager: managers[2].email })
      for (const item of created) {
        const key = emailKey(item.email), existing = accountByEmail.get(key)
        if (existing) continue
        const generated = password()
        const account = await m.save(User, m.create(User, { name: item.name, email: item.email, passwordHash: await bcrypt.hash(generated, 12), role: item.role, division: item.division, group: item.group, managedDivision: item.role === UserRole.InventoryManager ? item.division : null, emailVerificationStatus: EmailVerificationStatus.Verified, verificationComment: "" }))
        accountByEmail.set(key, account)
        const manager = item.manager ? accountByEmail.get(emailKey(item.manager)) : undefined
        const profile = await m.save(Collaborator, m.create(Collaborator, { name: item.name, email: item.email, division: item.division, group: item.group, role: item.title, responsibleManagerId: manager?.id || null }))
        profileByEmail.set(key, profile)
        credentials.push(`${item.name} | ${item.email} | ${generated} | ${item.role} | ${item.title} | ${item.division} | ${item.manager || "—"}`)
      }
    })
    const fs = await import("node:fs/promises")
    const path = await import("node:path")
    const credentialsPath = process.env.DEMO_CREDENTIALS_PATH
      ? path.resolve(process.env.DEMO_CREDENTIALS_PATH)
      : path.resolve(__dirname, "../../../users.txt")
    await fs.writeFile(credentialsPath, credentials.join("\n") + "\n", { encoding: "utf8", flag: "wx" }).catch(async error => { if (error.code !== "EEXIST") throw error })
    console.log("Demo seed completed. New credentials were written only to local users.txt; existing collisions were preserved.")
  } finally { await dataSource.destroy() }
}
void main().catch(error => { console.error("Demo seed failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1 })
