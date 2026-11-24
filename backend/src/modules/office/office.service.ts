import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { Repository } from "typeorm"
import { OfficeWorkspace } from "./office-workspace.entity"
import { meetingRooms, workspaces } from "./office-layout"

@Injectable()
export class OfficeService {
  constructor(@InjectRepository(OfficeWorkspace) private readonly repository: Repository<OfficeWorkspace>) {}

  async getLayout() {
    const configurations = new Map((await this.repository.find()).map(item => [item.id, item]))
    return {
      floor: "Scalian Casablanca · R+1",
      workspaces: workspaces.map(definition => {
        const config = configurations.get(definition.id)
        return {
          ...definition,
          // Missing configuration fails closed instead of inventing availability.
          enabled: config?.enabled ?? false,
          assignable: config?.assignable ?? false,
          version: config?.version ?? 0,
        }
      }),
      meetingRooms,
    }
  }

  async configure(id: string, body: unknown) {
    const definition = workspaces.find(item => item.id === id)
    if (!definition) throw new NotFoundException("Unknown workspace")
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new BadRequestException("Expected a workspace configuration")
    }
    const input = body as Record<string, unknown>
    if (Object.keys(input).some(key => !["enabled", "assignable", "version"].includes(key)) ||
        typeof input.enabled !== "boolean" || typeof input.assignable !== "boolean" ||
        !Number.isInteger(input.version) || Number(input.version) < 1) {
      throw new BadRequestException("enabled and assignable must be booleans; version must be a positive integer")
    }
    if (definition.kind === "workstation" && !input.assignable) {
      throw new BadRequestException("Use enabled to take an open-space workstation out of service")
    }
    const result = await this.repository.update({ id, version: Number(input.version) }, {
      enabled: input.enabled, assignable: input.assignable, version: Number(input.version) + 1,
    })
    if (!result.affected) throw new ConflictException("Configuration changed. Reload the map and try again.")
    return this.getLayout()
  }
}
