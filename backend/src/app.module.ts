import { UniqueNormalizedUserEmail1795100000000 } from "./database/migrations/1795100000000-UniqueNormalizedUserEmail"
import { InitializeLegacySchema1793000000000 } from "./database/migrations/1793000000000-InitializeLegacySchema"
import { RepairWorkspaceIntegrity1795000000000 } from "./database/migrations/1795000000000-RepairWorkspaceIntegrity"
import { validateAuthenticationEnvironment } from "./modules/auth/auth-configuration"
import { MeetingRoom, MeetingRoomReservation, MeetingRoomBlockedInterval, MeetingReservationAudit } from "./modules/meeting-rooms/meeting-room.entity"
import { MeetingRoomsModule } from "./modules/meeting-rooms/meeting-rooms.module"
import { AddMeetingRooms1794873600000 } from "./database/migrations/1794873600000-AddMeetingRooms"
import { WorkspaceAssignment, WorkspaceChangeRequest, AssignmentAudit } from "./modules/office/workspace-assignment.entity"
import { AddWorkspaceAssignments1794355200000 } from "./database/migrations/1794355200000-AddWorkspaceAssignments"
import { Module } from "@nestjs/common"
import { ConfigModule, ConfigService } from "@nestjs/config"
import { TypeOrmModule } from "@nestjs/typeorm"
import { AppController } from "./app.controller"
import { AppService } from "./app.service"
import { AnalyticsModule } from "./modules/analytics/analytics.module"
import { AuthModule } from "./modules/auth/auth.module"
import { Collaborator } from "./modules/collaborators/collaborator.entity"
import { CollaboratorsModule } from "./modules/collaborators/collaborators.module"
import { RatingHistory } from "./modules/collaborators/rating-history.entity"
import { MissingItemRequest } from "./modules/missing-item-requests/missing-item-request.entity"
import { MissingItemRequestsModule } from "./modules/missing-item-requests/missing-item-requests.module"
import { NotificationsModule } from "./modules/notifications/notifications.module"
import { Notification } from "./modules/notifications/notification.entity"
import { NotificationSeen } from "./modules/notifications/notification-seen.entity"
import { Part } from "./modules/parts/part.entity"
import { PartsModule } from "./modules/parts/parts.module"
import { Purchase } from "./modules/purchases/purchase.entity"
import { PurchasesModule } from "./modules/purchases/purchases.module"
import { PartRequest } from "./modules/requests/part-request.entity"
import { RequestsModule } from "./modules/requests/requests.module"
import { Reservation } from "./modules/reservations/reservation.entity"
import { ReservationsModule } from "./modules/reservations/reservations.module"
import { AppSetting } from "./modules/settings/app-setting.entity"
import { SettingsModule } from "./modules/settings/settings.module"
import { Supplier } from "./modules/suppliers/supplier.entity"
import { SuppliersModule } from "./modules/suppliers/suppliers.module"
import { User } from "./modules/users/user.entity"
import { UsersModule } from "./modules/users/users.module"
import { AddPartDivision1793404800000 } from "./database/migrations/1793404800000-AddPartDivision"
import { AddOfficeWorkspaces1793577600000 } from "./database/migrations/1793577600000-AddOfficeWorkspaces"
import { OfficeWorkspace } from "./modules/office/office-workspace.entity"
import { OfficeModule } from "./modules/office/office.module"

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateAuthenticationEnvironment }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: "postgres",
        host: configService.get<string>("DB_HOST", "localhost"),
        port: Number(configService.get<string>("DB_PORT", "5432")),
        username: configService.get<string>("DB_USERNAME", "postgres"),
        password: configService.get<string>("DB_PASSWORD", "postgres"),
        database: configService.get<string>("DB_DATABASE", "stock_dashboard"),
        migrations: [InitializeLegacySchema1793000000000, AddPartDivision1793404800000, AddOfficeWorkspaces1793577600000, AddWorkspaceAssignments1794355200000, AddMeetingRooms1794873600000, RepairWorkspaceIntegrity1795000000000, UniqueNormalizedUserEmail1795100000000],
        migrationsRun: true,
        entities: [
          Part,
          Collaborator,
          Reservation,
          User,
          PartRequest,
          MissingItemRequest,
          RatingHistory,
          AppSetting,
          Purchase,
          Supplier,
          Notification,
          NotificationSeen,
          MeetingRoom, MeetingRoomReservation, MeetingRoomBlockedInterval, MeetingReservationAudit,
          OfficeWorkspace, WorkspaceAssignment, WorkspaceChangeRequest, AssignmentAudit,
        ],
        synchronize:
          process.env.NODE_ENV !== "production" &&
          configService.get<string>("DB_SYNCHRONIZE", "false") === "true",
      }),
    }),
    UsersModule,
    AuthModule,
    PartsModule,
    CollaboratorsModule,
    ReservationsModule,
    AnalyticsModule,
    RequestsModule,
    MissingItemRequestsModule,
    SettingsModule,
    PurchasesModule,
    SuppliersModule,
    NotificationsModule,
    OfficeModule,
    MeetingRoomsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
