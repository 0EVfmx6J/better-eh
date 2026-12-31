import { Body, Controller, Header, HttpCode, Post } from "@nestjs/common";
import { syncContentType } from "@better-eh/core/sync-crypto";
import { BackupService } from "../backup/backup.service.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";

@Controller("v1")
// 控制指令和每个 ZIP 分块都使用配对连接的请求及响应密文。
export class BackupController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly backup: BackupService,
  ) {}

  @Post("backup")
  @HttpCode(200)
  @Header("Content-Type", syncContentType)
  async exchange(@Body() body: unknown) {
    const request = await this.encryption.openRequest(body, syncContentType);
    const { bytes, ...data } = await this.backup.exchange(request.payload, request.bytes);
    return request.respond(data, bytes);
  }
}
