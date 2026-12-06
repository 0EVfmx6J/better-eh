import { Body, Controller, Header, HttpCode, Post, StreamableFile, UnauthorizedException } from "@nestjs/common";
import { z } from "zod";
import { pageCacheContentType } from "@better-eh/core/page-cache";
import { CacheService } from "../service/cache.service.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";

const pageCacheRequestSchema = z.strictObject({
  action: z.enum(["get", "put"]),
  key: z.string().regex(/^[a-f0-9]{64}$/),
});

@Controller("v1")
// 使用配对密钥读写共享的画廊详情和阅读页。
export class PageCacheController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly cache: CacheService,
  ) {}

  @Post("page-cache")
  @HttpCode(200)
  @Header("Content-Type", pageCacheContentType)
  async exchange(@Body() body: unknown) {
    const request = Buffer.isBuffer(body) ? await this.encryption.openRequest(body).catch(() => undefined) : undefined;
    if (!request) {
      throw new UnauthorizedException({ error: "invalid_sync_envelope" });
    }

    const decoded = pageCacheRequestSchema.safeParse(request.payload);
    const response = async (status: number, bytes?: Uint8Array) =>
      new StreamableFile(await request.sealResponse({ status }, bytes), { type: pageCacheContentType });
    if (!decoded.success) {
      return response(400);
    }
    const { action, key } = decoded.data;
    if (action === "put") {
      return response(request.bytes ? await this.cache.putPage(key, request.bytes) : 400);
    }
    if (request.bytes !== undefined) {
      return response(400);
    }
    const page = await this.cache.getPage(key);
    return page ? response(200, page) : response(404);
  }
}
