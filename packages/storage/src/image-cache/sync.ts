import type { CacheRules } from "@better-eh/core/cache";
import {
  cachedImageExtension,
  cachedImageType,
  imageCacheContentType,
  maxCachedImageBytes,
} from "@better-eh/core/image-cache";
import { createCacheTransport } from "../cache-transport";

interface ImageResource {
  /**
   * 封面、缩略图或正文图片。
   */
  kind: "cover" | "thumbnail" | "reader";
  /**
   * 当前原站的域名。
   */
  site: string;
  /**
   * 缩略图批次或正文页的原站地址。
   */
  pageHref?: string;
  /**
   * 封面或缩略图的图片键。
   */
  imageKey?: string;
}

/**
 * 读写同步服务上的图片缓存。
 *
 * @param endpoint 同步接口地址。
 * @param pairingCode 配对码。
 * @param imageKey 从图片下载地址计算缓存键。
 * @return 图片缓存的查询及写入方法。
 */
export function createImageSync(endpoint: string, pairingCode: string, imageKey: CacheRules["imageKey"]) {
  const exchange = createCacheTransport(new URL("image-cache", endpoint), pairingCode, imageCacheContentType);
  return {
    async read(resource: ImageResource, signal: AbortSignal): Promise<Blob | undefined> {
      const reply = await exchange({ action: "get", resource }, 5000, signal).catch(() => undefined);
      const bytes = reply?.bytes;
      const extension = bytes && bytes.length <= maxCachedImageBytes && cachedImageExtension(bytes);
      return extension && bytes ? new Blob([bytes], { type: cachedImageType(extension) }) : undefined;
    },
    async write(resource: ImageResource, image: Blob, url: string, replace = false): Promise<void> {
      const payload = {
        action: "put",
        resource: { ...resource, imageKey: resource.imageKey ?? (await imageKey(url)) },
        replace: replace ? true : undefined,
      };
      await exchange(payload, 30_000, undefined, new Uint8Array(await image.arrayBuffer()));
    },
  };
}
