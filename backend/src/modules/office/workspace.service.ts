import { notificationEntities } from "../notifications/notification-input"
import { emailKey, emailKeySql, uniqueEmailMatch } from "../../common/email-identity"
import { assignmentDto, requestDto, decisionDto, workspaceInput as workspaceInputForPreview, WorkspaceInput } from "./workspace.dto"
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common"
import { DataSource, EntityManager, In } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { Collaborator } from "../collaborators/collaborator.entity"
import { User, UserRole } from "../users/user.entity"
import { Reservation, ReservationStatus } from "../reservations/reservation.entity"
import { Notification, NotificationType } from "../notifications/notification.entity"
import { OfficeWorkspace } from "./office-workspace.entity"
import { workspaces } from "./office-layout"
import { AssignmentAudit, WorkspaceAssignment, WorkspaceChangeRequest } from "./workspace-assignment.entity"
import { date, day, occupies, overlaps, preview, schedule, today, firstConflict } from "./workspace-schedule"

@Injectable()
export class WorkspaceService {
  constructor(private readonly db: DataSource) {}
  // All office mutations take the same transaction-scoped lock. Under READ COMMITTED,
  // each validation after acquiring it sees the previous writer's committed state.
  private async write<T>(fn: (m: EntityManager) => Promise<T>) {
    return this.db.transaction("READ COMMITTED", async m => { await m.query('SELECT pg_advisory_xact_lock(73421, 2)'); return fn(m) })
  }
  private async employee(m: EntityManager, id: number) {
    const employee = await m.findOneBy(Collaborator, { id })
    if (!employee) throw new NotFoundException("Employee profile not found")
    return employee
  }
  private async account(m: EntityManager, e: Collaborator) {
    return uniqueEmailMatch(m.getRepository(User), e.email)
  }
  private async own(m: EntityManager, u: AuthenticatedUser) {
    const employee = await uniqueEmailMatch(m.getRepository(Collaborator), u.email)
    if (!employee) throw new NotFoundException("No linked employee profile. Ask Admin to link your existing profile email.")
    return employee
  }
  private async owns(m: EntityManager, u: AuthenticatedUser, e: Collaborator) {
    return emailKey(e.email) === emailKey(u.email) && (await this.own(m, u)).id === e.id
  }
  private async actor(m: EntityManager, user: AuthenticatedUser) {
    const current = await m.findOneBy(User, { id: user.id })
    if (!current) throw new ForbiddenException()
    return current
  }
  private async accountsForEmployees(m: EntityManager, employees: Collaborator[]) {
    const emails = [...new Set(employees.map(employee => emailKey(employee.email)))]
    const accounts = emails.length
      ? await m.getRepository(User).createQueryBuilder("account")
        .select(["account.id", "account.email", "account.role"])
        .where(emailKeySql("account.email") + " = ANY(:emails)", { emails })
        .getMany()
      : []
    const matches = new Map<string, User | null>()
    for (const account of accounts) {
      const key = emailKey(account.email)
      matches.set(key, matches.has(key) ? null : account)
    }
    return (employee: Collaborator) => {
      const account = matches.get(emailKey(employee.email))
      if (account === null) throw new ConflictException("Ambiguous identity; contact Admin for a reviewed correction")
      return account
    }
  }
  private async canManage(m: EntityManager, u: AuthenticatedUser, e: Collaborator, lookup?: (employee: Collaborator) => User | undefined) {
    if (u.role === UserRole.Admin) return true
    const account = lookup ? lookup(e) : await this.account(m, e)
    const self = emailKey(e.email) === emailKey(u.email)
    if (u.role === UserRole.InventoryManager && self) return true
    return u.role === UserRole.InventoryManager && e.responsibleManagerId === u.id &&
      !self && account?.role !== UserRole.InventoryManager && account?.role !== UserRole.Admin
  }
  private async visible(m: EntityManager, u: AuthenticatedUser, e: Collaborator, lookup?: (employee: Collaborator) => User | undefined) {
    return await this.owns(m, u, e) || await this.canManage(m, u, e, lookup)
  }
  async employees(u: AuthenticatedUser) {
    const m = this.db.manager
    const all = await m.find(Collaborator, { order: { name: 'ASC' } })
    const lookup = u.role === UserRole.Admin ? undefined : await this.accountsForEmployees(m, all)
    const result: { id: number; name: string; email: string; division: string; responsibleManagerId: number | null; canAssign: boolean }[] = []
    for (const e of all) if (await this.visible(m, u, e, lookup)) result.push({ id: e.id, name: e.name, email: e.email, division: e.division, responsibleManagerId: e.responsibleManagerId, canAssign: await this.canManage(m, u, e, lookup) })
    return result
  }
  async managers(u: AuthenticatedUser) {
    if (u.role !== UserRole.Admin) throw new ForbiddenException()
    return (await this.db.manager.findBy(User, { role: UserRole.InventoryManager })).map(x => ({ id: x.id, name: x.name }))
  }
  async reporting(id: number, managerId: number | null, user: AuthenticatedUser) {
    if (managerId !== null && (!Number.isInteger(managerId) || managerId < 1)) throw new BadRequestException("Invalid Manager")
    return this.write(async m => {
      const u = await this.actor(m, user)
      if (u.role !== UserRole.Admin) throw new ForbiddenException()
      const e = await this.employee(m, id)
      if (managerId !== null) {
        const manager = await m.findOneBy(User, { id: managerId, role: UserRole.InventoryManager })
        if (!manager || emailKey(manager.email) === emailKey(e.email)) throw new BadRequestException("Choose a different responsible Manager")
      }
      // Do not overwrite a concurrent inventory-return rating with this read snapshot.
      await m.update(Collaborator, { id: e.id }, { responsibleManagerId: managerId })
      return this.employee(m, e.id)
    })
  }
  async assignments(u: AuthenticatedUser) {
    const employees = await this.employees(u)
    const employeeIds = new Set(employees.map(employee => employee.id))
    return (await this.db.manager.find(WorkspaceAssignment, { order: { startDate: 'DESC' } })).filter(a => employeeIds.has(a.employeeId))
  }
  async profile(id: number | undefined, u: AuthenticatedUser) {
    const m = this.db.manager, e = id ? await this.employee(m, id) : await this.own(m, u)
    if (!await this.visible(m, u, e)) throw new ForbiddenException()
    const history = await m.find(WorkspaceAssignment, { where: { employeeId: e.id }, order: { startDate: 'ASC', id: 'ASC' } })
    const currentDate = today()
    const current = history.find(a => !a.cancelled && a.startDate <= currentDate && (!a.endDate || a.endDate >= currentDate)) || null
    const upcoming = history.filter(a => !a.cancelled && a.startDate > currentDate)
    const attendance = Array.from({ length: 28 }, (_, i) => {
      const d = date(day(currentDate) + i)
      const assignment = history.find(a => !a.cancelled && a.startDate <= d && (!a.endDate || a.endDate >= d))
      const office = assignment ? occupies(assignment, d) : false
      return { date: d, workspaceId: office ? assignment!.workspaceId : null, status: !assignment ? 'UNASSIGNED' : office ? 'OFFICE' : 'REMOTE' }
    })
    const nextOfficeDates = history.filter(a => !a.cancelled && (!a.endDate || a.endDate >= currentDate)).flatMap(a => {
      const start = a.startDate > currentDate ? a.startDate : currentDate
      const next = preview(a, start).find(d => d.office)
      return next ? [next.date] : []
    }).sort()
    const nextOfficeDate = nextOfficeDates[0] || null
    const nextOfficeWeek = nextOfficeDate ? (() => {
      const monday = day(nextOfficeDate) - ((new Date(nextOfficeDate).getUTCDay() + 6) % 7)
      return { startDate: date(monday), endDate: date(monday + 6), nextAttendanceDate: nextOfficeDate }
    })() : null
    const equipment = await m.find(Reservation, { where: { collaboratorId: e.id, status: ReservationStatus.Borrowed }, relations: { part: true } })
    return { employee: { id: e.id, name: e.name }, current, upcoming, currentAttendance: attendance[0].status, nextOfficeWeek, attendance, history, equipment, canRequest: u.role !== UserRole.Admin && emailKey(e.email) === emailKey(u.email), canAssign: await this.canManage(m, u, e) }
  }
  async availability(value: string, u: AuthenticatedUser, week = false) {
    day(value)
    const m = this.db.manager, all = await m.findBy(WorkspaceAssignment, { cancelled: false })
    const result: Record<string, object> = {}
    const dates = Array.from({ length: week ? 7 : 1 }, (_, i) => date(day(value) + i))
    const workspaceIds = new Set(workspaces.map(workspace => workspace.id))
    const assignmentsByWorkspace = new Map<string, WorkspaceAssignment[]>()
    for (const assignment of all) {
      if (!workspaceIds.has(assignment.workspaceId) || !dates.some(d => occupies(assignment, d))) continue
      const occupants = assignmentsByWorkspace.get(assignment.workspaceId) ?? []
      occupants.push(assignment)
      assignmentsByWorkspace.set(assignment.workspaceId, occupants)
    }
    const employeeIds = [...new Set([...assignmentsByWorkspace.values()].flatMap(rows => rows.map(a => a.employeeId)))]
    const employees = employeeIds.length ? await m.findBy(Collaborator, { id: In(employeeIds) }) : []
    const employeesById = new Map(employees.map(employee => [employee.id, employee]))
    const lookup = u.role === UserRole.Admin ? undefined : await this.accountsForEmployees(m, employees)
    for (const w of workspaces) {
      const occupants = assignmentsByWorkspace.get(w.id) ?? []
      const details: object[] = []
      for (const a of occupants) {
        const e = employeesById.get(a.employeeId)
        if (!e) throw new NotFoundException("Employee profile not found")
        if (await this.visible(m, u, e, lookup)) details.push({ ...a, employeeName: e.name })
      }
      result[w.id] = { occupied: occupants.length > 0, occupants: details,
        occupiedDates: dates.filter(d => occupants.some(a => occupies(a, d))), periodDays: dates.length }
    }
    return result
  }
  private async validate(m: EntityManager, e: Collaborator, input: WorkspaceInput, u: AuthenticatedUser, direct: boolean) {
    const s = schedule(input)
    const w = await m.findOne(OfficeWorkspace, { where: { id: input.workspaceId }, lock: { mode: "pessimistic_read" } })
    const definition = workspaces.find(x => x.id === input.workspaceId)
    if (!w?.enabled || !w.assignable || !definition) throw new BadRequestException("Workspace is not enabled and assignable")
    if (definition.kind === 'office' && ((direct && u.role !== UserRole.Admin) || s.mode !== 'FULL_ONSITE')) throw new ForbiddenException("Only Admin may assign private offices, using FULL_ONSITE")
    if (direct && !await this.canManage(m, u, e)) throw new ForbiddenException("Only Admin or the employee's responsible Manager may assign this workspace")
    return s
  }
  private async audit(m: EntityManager, a: WorkspaceAssignment, u: AuthenticatedUser, action: string) {
    await m.save(AssignmentAudit, m.create(AssignmentAudit, { assignmentId: a.id, actorId: u.id, action, snapshot: { ...a } }))
  }
  private async notify(m: EntityManager, ids: number[], title: string, message: string, targetId: number, actionable = false, targetPage = "Workspace Requests") {
    for (const notification of notificationEntities(m.getRepository(Notification), ids, { title, message, type: NotificationType.WorkspaceChanged, targetPage, targetId, isActionable: actionable })) await m.save(Notification, notification)
  }
  private async apply(m: EntityManager, e: Collaborator, input: WorkspaceInput, u: AuthenticatedUser, notify = true) {
    const s = await this.validate(m, e, input, u, true)
    const all = await m.findBy(WorkspaceAssignment, { cancelled: false })
    // Reassignment replaces the employee's schedule from the effective date onward.
    // Validate other occupants before changing any historical records.
    for (const a of all) if (a.employeeId !== e.id && a.workspaceId === input.workspaceId && overlaps(s, a)) throw new ConflictException("Workspace occupancy conflicts with an existing assignment")
    for (const a of all.filter(a => a.employeeId === e.id && (!a.endDate || a.endDate >= s.startDate))) {
      if (s.endDate && a.startDate > s.endDate) continue
      if (s.endDate && (!a.endDate || a.endDate > s.endDate)) {
        const tail = await m.save(WorkspaceAssignment, m.create(WorkspaceAssignment, { employeeId: a.employeeId, workspaceId: a.workspaceId, mode: a.mode, startDate: date(day(s.endDate) + 1), endDate: a.endDate, referenceMonday: a.referenceMonday, officeWeek: a.officeWeek, createdBy: u.id }))
        await this.audit(m, tail, u, 'PRESERVED_FUTURE')
      }
      if (a.startDate >= s.startDate) a.cancelled = true
      else a.endDate = date(day(s.startDate) - 1)
      await m.save(a); await this.audit(m, a, u, 'REPLACED')
    }
    const a = await m.save(WorkspaceAssignment, m.create(WorkspaceAssignment, { ...s, employeeId: e.id, workspaceId: input.workspaceId, createdBy: u.id }))
    await this.audit(m, a, u, 'CREATED')
    const account = await this.account(m, e)
    if (account && notify) await this.notify(m, [account.id], 'Workspace assignment changed', `${input.workspaceId}: ${s.mode}, from ${s.startDate}`, a.id, false, "My Workspace")
    return a
  }
  async assign(value: unknown, user: AuthenticatedUser) {
    const input = assignmentDto(value)
    return this.write(async m => this.apply(m, await this.employee(m, Number(input.employeeId)), input, await this.actor(m, user)))
  }
  async cancel(id: number, user: AuthenticatedUser) {
    return this.write(async m => {
      const u = await this.actor(m, user), a = await m.findOneBy(WorkspaceAssignment, { id })
      if (!a) throw new NotFoundException()
      const e = await this.employee(m, a.employeeId)
      if (!await this.canManage(m, u, e) || (workspaces.find(w => w.id === a.workspaceId)?.kind === 'office' && u.role !== UserRole.Admin)) throw new ForbiddenException()
      if (a.cancelled) throw new ConflictException("Assignment already cancelled")
      a.cancelled = true; await m.save(a); await this.audit(m, a, u, 'CANCELLED')
      const account = await this.account(m, e)
      if (account) await this.notify(m, [account.id], 'Workspace assignment cancelled', a.workspaceId, a.id, false, "My Workspace")
      return a
    })
  }
  private async route(m: EntityManager, e: Collaborator) {
    const account = await this.account(m, e)
    if (account?.role === UserRole.InventoryManager || !e.responsibleManagerId) return null
    const manager = await m.findOneBy(User, { id: e.responsibleManagerId, role: UserRole.InventoryManager })
    return manager && manager.id !== account?.id ? manager.id : null
  }
  async request(value: unknown, user: AuthenticatedUser) {
    const input = requestDto(value)
    return this.write(async m => {
      const u = await this.actor(m, user), e = await this.own(m, u)
      if (input.employeeId !== undefined && input.employeeId !== e.id) throw new ForbiddenException("Requests must belong to the authenticated employee")
      if (u.role === UserRole.Admin) throw new BadRequestException("Admin manages assignments directly")
      const s = await this.validate(m, e, input, u, false)
      if (typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 4000) throw new BadRequestException("Provide a reason (up to 4000 characters)")
      const approverId = await this.route(m, e)
      const current = (await m.findBy(WorkspaceAssignment, { employeeId: e.id, cancelled: false })).find(a => a.startDate <= today() && (!a.endDate || a.endDate >= today()))
      const r = await m.save(WorkspaceChangeRequest, m.create(WorkspaceChangeRequest, { ...s, employeeId: e.id, workspaceId: input.workspaceId, createdBy: u.id, currentAssignmentId: current?.id || null, approverId, reason: input.reason.trim() }))
      const ids = approverId ? [approverId] : (await m.findBy(User, { role: UserRole.Admin })).map(a => a.id)
      await this.notify(m, ids.filter(id => id !== u.id), 'Workspace change requested', `${e.name} requests ${input.workspaceId}. Availability is provisional.`, r.id, true)
      return r
    })
  }
  async requests(u: AuthenticatedUser) {
    const m = this.db.manager, all = await m.find(WorkspaceChangeRequest, { order: { createdAt: 'DESC' } })
    const result: object[] = []
    for (const r of all) {
      const e = await this.employee(m, r.employeeId)
      const own = await this.owns(m, u, e)
      const canDecide = !own && (u.role === UserRole.Admin || (u.role === UserRole.InventoryManager && await this.route(m, e) === u.id && await this.canManage(m, u, e)))
      const canApprove = canDecide && (u.role === UserRole.Admin || workspaces.find(w => w.id === r.workspaceId)?.kind === 'workstation')
      if (u.role === UserRole.Admin || own || canDecide) {
        const currentAssignment = r.currentAssignmentId ? await m.findOneBy(WorkspaceAssignment, { id: r.currentAssignmentId }) : null
        const approver = r.approverId ? await m.findOneBy(User, { id: r.approverId }) : null
        result.push({ ...r, employeeName: e.name, currentAssignment, approverName: approver?.name || 'Admin', canDecide, canApprove, own })
      }
    }
    return result
  }
  async decide(id: number, value: unknown, user: AuthenticatedUser) {
    const input = decisionDto(value)
    return this.write(async m => {
      const u = await this.actor(m, user), r = await m.findOneBy(WorkspaceChangeRequest, { id })
      if (!r) throw new NotFoundException()
      if (r.status !== 'PENDING') throw new ConflictException("Request is no longer pending")
      const e = await this.employee(m, r.employeeId), own = await this.owns(m, u, e)
      if (input.status === 'CANCELLED') { if (!own) throw new ForbiddenException() }
      else {
        if (own || (u.role !== UserRole.Admin && (!await this.canManage(m, u, e) || await this.route(m, e) !== u.id))) throw new ForbiddenException("Not an authorized approver")
        if (!['APPROVED', 'REJECTED'].includes(input.status)) throw new BadRequestException("Invalid decision")
        if (input.status === 'REJECTED' && !String(input.decisionComment || '').trim()) throw new BadRequestException("Provide a rejection reason")
        if (input.status === 'APPROVED') await this.apply(m, e, r, u, false)
        r.approverId = u.id
      }
      r.status = input.status; r.decisionComment = String(input.decisionComment || '').slice(0, 4000)
      await m.save(r)
      await m.update(Notification, { targetPage: 'Workspace Requests', targetId: r.id, isActionable: true }, { isActionable: false })
      const account = await this.account(m, e)
      if (account && r.status !== 'CANCELLED') await this.notify(m, [account.id], `Workspace request ${r.status.toLowerCase()}`, r.decisionComment || r.workspaceId, r.id)
      return r
    })
  }
  async history(u: AuthenticatedUser) {
    if (u.role !== UserRole.Admin) throw new ForbiddenException()
    return this.db.manager.find(AssignmentAudit, { order: { createdAt: 'DESC' } })
  }
  async assignmentPreview(value: unknown, user: AuthenticatedUser, asRequest = false) {
    // Requests are not submitted yet, so their reason is not needed for a preview.
    const input = asRequest ? workspaceInputForPreview(value) : assignmentDto(value)
    return this.write(async m => {
      const u = await this.actor(m, user)
      const e = asRequest ? await this.own(m, u) : await this.employee(m, (input as ReturnType<typeof assignmentDto>).employeeId)
      if (asRequest && u.role === UserRole.Admin) throw new ForbiddenException("Admin manages assignments directly")
      const s = await this.validate(m, e, input, u, !asRequest)
      const others = (await m.findBy(WorkspaceAssignment, { workspaceId: input.workspaceId, cancelled: false })).filter(a => a.employeeId !== e.id)
      const conflicts = others.map(a => firstConflict(s, a)).filter((d): d is string => d !== null).sort()
      const firstConflictDate = conflicts[0] || null
      return {
        available: firstConflictDate === null, firstConflictDate,
        days: preview(s).map(d => ({ ...d, available: !d.office || !others.some(a => occupies(a, d.date)) })),
        provisional: true,
      }
    })
  }
  preview(input: any) { return preview(schedule(input)) }
}
