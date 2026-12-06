import { Controller, Get } from "@nestjs/common";

@Controller()
// 提供服务健康检查。
export class HealthController {
  @Get("health")
  health() {
    return { status: "ok" };
  }
}
