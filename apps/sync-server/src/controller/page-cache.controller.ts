import { Body, Controller, Header, HttpCode, Post, StreamableFile, UnauthorizedException } from "@nestjs/common";
import { pageCacheContentType } from "@better-eh/core/page-cache";
import { bookRequestSchema, pageCacheRequestSchema } from "../dto/cache-request.ts";
import { CacheService } from "../service/cache.service.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";

@Controller("v1")
// 使用配对密钥读写共享的画廊详情和阅读页。
export class PageCacheController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly cache: CacheService,
  ) {}

  @Post("book-cache")
  @HttpCode(200)
  @Header("Content-Type", pageCacheContentType)
  async checkBook(@Body() body: unknown) {
    const request = Buffer.isBuffer(body) ? await this.encryption.openRequest(body).catch(() => undefined) : undefined;
    if (!request) {
      throw new UnauthorizedException({ error: "invalid_sync_envelope" });
    }
    const decoded = bookRequestSchema.safeParse(request.bytes === undefined ? request.payload : undefined);
    const data = decoded.data;
    const result = !data
      ? { status: 400 }
      : data.action === "inventory"
        ? await this.cache.inventory(data.galleryHref, data.scope)
        : await this.cache.checkBook(data.items);
    return new StreamableFile(await request.sealResponse(result), { type: pageCacheContentType });
  }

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
    const { action, pageHref } = decoded.data;
    if (action === "put") {
      return response(request.bytes ? await this.cache.putPage(pageHref, request.bytes) : 400);
    }
    if (request.bytes !== undefined) {
      return response(400);
    }
    const page = await this.cache.getPage(pageHref);
    return page ? response(200, page) : response(404);
  }
}
