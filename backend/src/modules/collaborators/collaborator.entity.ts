import { User } from "../users/user.entity"
import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  ManyToOne,
  JoinColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm"
import { Reservation } from "../reservations/reservation.entity"

import { CollaboratorGroup, Division } from "../../common/organization"
export { CollaboratorGroup, Division } from "../../common/organization"

@Entity("collaborators")
export class Collaborator {
  @PrimaryGeneratedColumn()
  id: number

  @Column({ type: "int", nullable: true })
  responsibleManagerId: number | null

  @ManyToOne(() => User, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "responsibleManagerId", foreignKeyConstraintName: "collaborators_responsible_manager_fk" })
  responsibleManager?: User | null

  @Column()
  name: string

  @Column()
  email: string

  @Column({ type: "enum", enum: Division })
  division: Division

  @Column({ name: "collaborator_group", type: "enum", enum: CollaboratorGroup })
  group: CollaboratorGroup

  @Column()
  role: string

  @Column({ default: 5, type: "float" })
  rating: number

  @OneToMany(() => Reservation, (reservation) => reservation.collaborator)
  reservations: Reservation[]

  @CreateDateColumn()
  createdAt: Date

  @UpdateDateColumn()
  updatedAt: Date
}
