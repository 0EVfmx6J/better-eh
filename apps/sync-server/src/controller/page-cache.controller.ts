import { Body, Controller, Header, HttpCode, Post } from "@nestjs/common";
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
    const request = await this.encryption.openRequest(body, pageCacheContentType);
    const decoded = bookRequestSchema.safeParse(request.bytes === undefined ? request.payload : undefined);
    const data = decoded.data;
    if (!data) {
      return request.respond({ status: 400 });
    }
    if (data.action === "clear") {
      return request.respond(await this.cache.clearBook(data.galleryHref, data.scope, data.revision));
    }
    return request.respond(
      data.action === "inventory"
        ? await this.cache.inventory(data.galleryHref, data.scope)
        : await this.cache.checkBook(data.items),
    );
  }

  @Post("page-cache")
  @HttpCode(200)
  @Header("Content-Type", pageCacheContentType)
  async exchange(@Body() body: unknown) {
    const request = await this.encryption.openRequest(body, pageCacheContentType);

    const decoded = pageCacheRequestSchema.safeParse(request.payload);
    const response = (status: number, bytes?: Uint8Array) => request.respond({ status }, bytes);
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
