import type { GalleryImageLoader, OriginImageLoader, ReaderImageLoader } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { createLocalImageCache } from "./local";
import { downloadImage } from "./origin";
import { shareGalleryImageLoads } from "./share-gallery-image-loads";
import { createImageSync } from "./sync";

type ImageResource = Parameters<ReturnType<typeof createImageSync>["read"]>[0];

/**
 * 创建共用同步图片缓存的正文和画廊图片加载器。
 *
 * @param loadOrigin 从原站读取图片字节的方法。
 * @param site 当前站点域名。
 * @param rules 用来解析页面地址与图片键的缓存规则。
 * @param sync 可选的远程图片缓存。
 * @return 提供缓存读取和回填的加载函数。
 */
export function createImageCacheLoaders(
  loadOrigin: OriginImageLoader,
  site: string,
  rules: CacheRules,
  sync?: ReturnType<typeof createImageSync>,
) {
  const local = createLocalImageCache();
  const writes = new Map<string, Promise<void>>();

  async function read(key: string, signal: AbortSignal, resource?: ImageResource): Promise<Blob | undefined> {
    const pending = writes.get(key);
    if (pending) {
      await pending;
      signal.throwIfAborted();
    }
    const found = local.read(key);
    if (found || !sync || !resource) {
      return found;
    }
    const remote = await sync.read(resource, signal);
    signal.throwIfAborted();
    if (remote) {
      local.write(key, remote);
    }
    return remote;
  }

  function backfill(
    key: string,
    image: Blob,
    url: string,
    resource: ImageResource | undefined,
    replace?: boolean,
  ): void {
    if (!sync || !resource) {
      local.write(key, image);
      return;
    }
    const previous = writes.get(key) ?? Promise.resolve();
    const write = previous.then(async () => {
      await sync.write(resource, image, url, replace).catch(() => undefined);
      local.write(key, image);
      if (writes.get(key) === write) {
        writes.delete(key);
      }
    });
    writes.set(key, write);
  }

  async function download(
    source: Parameters<OriginImageLoader>[0],
    key: string,
    signal: AbortSignal,
    resource?: ImageResource,
  ) {
    const result = await downloadImage(loadOrigin, source, signal);
    if (!result) {
      return undefined;
    }
    let saved = false;
    return {
      image: result.image,
      cache() {
        if (!saved) {
          saved = true;
          backfill(key, result.image, result.url, resource, source.recovering);
        }
      },
    };
  }

  const loadReaderImage: ReaderImageLoader = async (frame, signal, onOrigin) => {
    if (signal.aborted) {
      return undefined;
    }
    const address = rules.address(frame.href);
    const resource =
      address?.page && address.site === site ? { kind: "reader" as const, site, pageHref: frame.href } : undefined;
    const key = address?.page ? [address.site, address.galleryId, address.page].join("/") : frame.href;
    if (!frame.recovering) {
      const cached = await read(key, signal, resource);
      if (cached) {
        return { image: cached };
      }
    }

    signal.throwIfAborted();
    onOrigin?.();
    return download(frame, key, signal, resource);
  };

  const loadGalleryImage: GalleryImageLoader = async (image, signal, galleryPageHref) => {
    if (signal.aborted) {
      return undefined;
    }
    const source = new URL(image);
    source.hash = "";
    const asset = await rules.imageKey(source.href);
    const address = galleryPageHref && rules.address(galleryPageHref);
    const resource: ImageResource = galleryPageHref
      ? { kind: "thumbnail", site, pageHref: galleryPageHref, imageKey: asset }
      : { kind: "cover", site, imageKey: asset };
    const key = JSON.stringify([
      site,
      address && address.site,
      address && address.galleryId,
      address && address.batch,
      asset,
    ]);
    const cached = await read(key, signal, resource);
    return cached ? { image: cached } : download({ image: source.href }, key, signal, resource);
  };
  return { loadReaderImage, loadGalleryImage: shareGalleryImageLoads(loadGalleryImage) };
}
