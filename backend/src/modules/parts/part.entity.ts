import {
  Column,
  Check,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm"
import { Reservation } from "../reservations/reservation.entity"
import { Division, inventoryDivisions } from "../../common/organization"

@Entity("parts")
@Check("CHK_parts_assigned_division", `"assignedDivision" IS NULL OR "assignedDivision" IN (${inventoryDivisions.map(value => `'${value}'`).join(", ")})`)
export class Part {
  @PrimaryGeneratedColumn()
  id: number

  @Column()
  name: string

  @Column()
  category: string

  // null is the explicit shared ownership assignment.
  @Column({ type: "varchar", nullable: true, default: null })
  assignedDivision: Division | null

  @Column({ default: "" })
  manufacturer: string

  @Column({ default: "" })
  reference: string

  @Column({ type: "int", default: 0 })
  totalQuantity: number

  @Column({ type: "int", default: 0 })
  availableQuantity: number

  @Column({ type: "int", default: 0 })
  reservedQuantity: number

  @Column({ type: "int", default: 0 })
  borrowedQuantity: number

  @Column({ type: "int", default: 0 })
  damagedQuantity: number

  @Column({ type: "int", default: 0 })
  quantity: number

  @Column()
  location: string

  @Column({ default: "", type: "text" })
  description: string

  @Column({ default: "", type: "text" })
  imageData: string

  @Column({ default: "", type: "text" })
  stockAllocationNote: string

  @Column({ default: "" })
  status: string

  @OneToMany(() => Reservation, (reservation) => reservation.part)
  reservations: Reservation[]

  @CreateDateColumn()
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date
}
