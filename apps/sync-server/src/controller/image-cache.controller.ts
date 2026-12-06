import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  StreamableFile,
  UnauthorizedException,
} from "@nestjs/common";
import { imageCacheContentType } from "@better-eh/core/image-cache";
import { imageCacheRequestSchema } from "../dto/image-cache-request.ts";
import { ImageCacheService } from "../service/image-cache.service.ts";
import { SyncEncryptionService } from "../service/sync-encryption.service.ts";

@Controller("v1")
// 通过同步服务的配对密钥读写图片缓存。
export class ImageCacheController {
  constructor(
    private readonly encryption: SyncEncryptionService,
    private readonly cache: ImageCacheService,
  ) {}

  @Post("image-cache")
  @HttpCode(HttpStatus.OK)
  @Header("Content-Type", imageCacheContentType)
  async exchange(@Body() body: unknown) {
    const request = Buffer.isBuffer(body) ? await this.encryption.openRequest(body).catch(() => undefined) : undefined;
    if (!request) {
      throw new UnauthorizedException({ error: "invalid_sync_envelope" });
    }

    const decoded = imageCacheRequestSchema.safeParse(request.payload);
    const response = async (status: number, type?: string, bytes?: Uint8Array) =>
      new StreamableFile(await request.sealResponse({ status, type }, bytes), { type: imageCacheContentType });
    if (!decoded.success) {
      return response(400);
    }
    const { action, key } = decoded.data;
    if (action === "put") {
      return response(request.bytes ? await this.cache.put(key, request.bytes, decoded.data.replace) : 400);
    }
    if (request.bytes !== undefined) {
      return response(400);
    }
    const image = await this.cache.get(key);
    return image ? response(200, image.type, image.bytes) : response(404);
  }
}
