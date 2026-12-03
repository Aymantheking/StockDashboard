import { Column, Entity, PrimaryColumn } from "typeorm"

@Entity({ name: "office_workspaces", synchronize: false })
export class OfficeWorkspace {
  @PrimaryColumn({ type: "varchar", length: 16 })
  id: string

  @Column({ default: true })
  enabled: boolean

  @Column({ default: false })
  assignable: boolean

  @Column({ type: "integer", default: 1 })
  version: number
}
