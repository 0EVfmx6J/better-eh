import {
  cachedImageExtension,
  cachedImageType,
  imageCacheContentType,
  maxCachedImageBytes,
} from "@better-eh/core/image-cache";
import { cacheKey, createCacheTransport } from "../cache-transport";

/**
 * 读写同步服务上的图片缓存。
 *
 * @param endpoint 同步接口地址。
 * @param pairingCode 配对码。
 * @return 图片缓存的查询及写入方法。
 */
export function createImageSync(endpoint: string, pairingCode: string) {
  const exchange = createCacheTransport(new URL("image-cache", endpoint), pairingCode, imageCacheContentType);
  return {
    async read(key: string, signal: AbortSignal): Promise<Blob | undefined> {
      const reply = await exchange({ action: "get", key: await cacheKey(key) }, 5000, signal).catch(() => undefined);
      const bytes = reply?.bytes;
      const extension = bytes && bytes.length <= maxCachedImageBytes && cachedImageExtension(bytes);
      return extension && bytes ? new Blob([bytes], { type: cachedImageType(extension) }) : undefined;
    },
    async write(key: string, image: Blob, replace = false): Promise<void> {
      const payload = { action: "put", key: await cacheKey(key), replace: replace ? true : undefined };
      await exchange(payload, 30_000, undefined, new Uint8Array(await image.arrayBuffer()));
    },
  };
}
