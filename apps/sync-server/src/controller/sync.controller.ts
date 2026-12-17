import { Body, Controller, Header, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { syncContentType } from "@better-eh/core/sync-crypto";
import { syncRequestSchema } from "../dto/sync-request.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";
import { SyncService } from "../service/sync.service.ts";

@Controller("v1")
// 验证加密请求，再调用同步服务并加密结果。
export class SyncController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly syncService: SyncService,
  ) {}

  @Post("sync")
  @HttpCode(HttpStatus.OK)
  @Header("Content-Type", syncContentType)
  async synchronize(@Body() body: unknown) {
    const request = await this.encryption.openRequest(body, syncContentType);

    const result = syncRequestSchema.safeParse(request.bytes === undefined ? request.payload : undefined);
    const updated = result.success ? this.syncService.synchronize(result.data) : undefined;
    const response = updated ? { status: 200, data: updated } : { status: result.success ? 409 : 400 };
    return request.respond(response);
  }
}
