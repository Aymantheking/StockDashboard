import { Injectable } from "@nestjs/common"
import { DataSource } from "typeorm"

@Injectable()
export class AppService {
  constructor(private readonly database: DataSource) {}

  getHealth() {
    return {
      message: "StockDashboard backend is running",
    }
  }

  async isReady() {
    if (!this.database.isInitialized) return false
    try {
      await this.database.query("SELECT 1")
      return true
    } catch {
      return false
    }
  }
}
