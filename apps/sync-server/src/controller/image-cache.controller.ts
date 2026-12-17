import { Body, Controller, Header, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { imageCacheContentType } from "@better-eh/core/image-cache";
import { imageCacheRequestSchema } from "../dto/cache-request.ts";
import { CacheService } from "../service/cache.service.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";

@Controller("v1")
// 通过同步服务的配对密钥读写图片缓存。
export class ImageCacheController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly cache: CacheService,
  ) {}

  @Post("image-cache")
  @HttpCode(HttpStatus.OK)
  @Header("Content-Type", imageCacheContentType)
  async exchange(@Body() body: unknown) {
    const request = await this.encryption.openRequest(body, imageCacheContentType);

    const decoded = imageCacheRequestSchema.safeParse(request.payload);
    const response = (status: number, type?: string, bytes?: Uint8Array) => request.respond({ status, type }, bytes);
    if (!decoded.success) {
      return response(400);
    }
    if (decoded.data.action === "put") {
      const { resource, replace } = decoded.data;
      return response(request.bytes ? await this.cache.put(resource, request.bytes, replace) : 400);
    }
    if (request.bytes !== undefined) {
      return response(400);
    }
    const image = await this.cache.get(decoded.data.resource);
    return image ? response(200, image.type, image.bytes) : response(404);
  }
}
