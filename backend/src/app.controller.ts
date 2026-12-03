import { Controller, Get, Header, Res } from "@nestjs/common"
import type { Response } from "express"
import { AppService } from "./app.service"

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth() {
    return this.appService.getHealth()
  }

  @Get("health/live")
  @Header("Cache-Control", "no-store")
  getLiveness() {
    return { status: "alive" }
  }

  @Get("health/ready")
  @Header("Cache-Control", "no-store")
  async getReadiness(@Res({ passthrough: true }) response: Response) {
    const ready = await this.appService.isReady()
    response.status(ready ? 200 : 503)
    return { status: ready ? "ready" : "unavailable" }
  }
}
