import type { OriginImageLoader } from "@better-eh/core";
import { cachedImageExtension, cachedImageType, maxCachedImageBytes } from "@better-eh/core/image-cache";

/**
 * 读取原站图片并取得缓存所需的图片格式。
 *
 * @param load 浏览器提供的原站图片加载器。
 * @param source 原站图片地址及重试信息。
 * @param signal 读取操作的取消信号。
 * @return 可展示和缓存的图片。
 */
export async function downloadImage(
  load: OriginImageLoader,
  source: Parameters<OriginImageLoader>[0],
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const result = await load(source, signal);
  if (!result || result.image.size > maxCachedImageBytes || signal.aborted) {
    return undefined;
  }
  const extension = cachedImageExtension(new Uint8Array(await result.image.slice(0, 16).arrayBuffer()));
  return extension ? { ...result, image: new Blob([result.image], { type: cachedImageType(extension) }) } : undefined;
}
