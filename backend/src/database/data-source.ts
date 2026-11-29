import { UniqueNormalizedUserEmail1795100000000 } from "./migrations/1795100000000-UniqueNormalizedUserEmail"
import { InitializeLegacySchema1793000000000 } from "./migrations/1793000000000-InitializeLegacySchema"
import { RepairWorkspaceIntegrity1795000000000 } from "./migrations/1795000000000-RepairWorkspaceIntegrity"
import { AddMeetingRooms1794873600000 } from "./migrations/1794873600000-AddMeetingRooms"
import { AddWorkspaceAssignments1794355200000 } from "./migrations/1794355200000-AddWorkspaceAssignments"
import "reflect-metadata"
import { ConfigModule, ConfigService } from "@nestjs/config"
import { DataSource } from "typeorm"
import { AddPartDivision1793404800000 } from "./migrations/1793404800000-AddPartDivision"
import { AddOfficeWorkspaces1793577600000 } from "./migrations/1793577600000-AddOfficeWorkspaces"

ConfigModule.forRoot()
const config = new ConfigService()

export default new DataSource({
  type: "postgres",
  host: config.get<string>("DB_HOST", "localhost"),
  port: Number(config.get<string>("DB_PORT", "5432")),
  username: config.get<string>("DB_USERNAME", "postgres"),
  password: config.get<string>("DB_PASSWORD", "postgres"),
  database: config.get<string>("DB_DATABASE", "stock_dashboard"),
  entities: [__dirname + "/../modules/**/*.entity.{ts,js}"],
  migrations: [InitializeLegacySchema1793000000000, AddPartDivision1793404800000, AddOfficeWorkspaces1793577600000, AddWorkspaceAssignments1794355200000, AddMeetingRooms1794873600000, RepairWorkspaceIntegrity1795000000000, UniqueNormalizedUserEmail1795100000000],
  synchronize: false,
})
