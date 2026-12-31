import type { GalleryImageLoader, OriginImageLoader, ReaderImageLoader } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import type { createBookDatabase } from "../book-cache/database";
import { createCacheWrites } from "../cache-writes";
import { createLocalImageCache } from "./local";
import { downloadImage } from "./origin";
import { shareGalleryImageLoads } from "./share-gallery-image-loads";
import { shareReaderImages } from "./share-reader-images";
import { createImageSync } from "./sync";

type ImageResource = Parameters<ReturnType<typeof createImageSync>["read"]>[0];

/**
 * 创建共用同步图片缓存的正文和画廊图片加载器。
 *
 * @param loadOrigin 从原站读取图片字节的方法。
 * @param site 当前站点域名。
 * @param rules 用来解析页面地址与图片键的缓存规则。
 * @param books 用户主动保存在本机的整本缓存。
 * @param sync 可选的远程图片缓存。
 * @return 提供缓存读取和回填的加载函数。
 */
export function createImageCacheLoaders(
  loadOrigin: OriginImageLoader,
  site: string,
  rules: CacheRules,
  books: ReturnType<typeof createBookDatabase>,
  sync?: ReturnType<typeof createImageSync>,
) {
  const local = createLocalImageCache();
  const queue = createCacheWrites();

  async function read(key: string, signal: AbortSignal, resource?: ImageResource): Promise<Blob | undefined> {
    signal.throwIfAborted();
    const found = local.read(key);
    if (found) {
      return found;
    }
    const saved = await books.readImage(key).catch(() => undefined);
    signal.throwIfAborted();
    const remote = saved ?? (sync && resource ? await sync.read(resource, signal) : undefined);
    signal.throwIfAborted();
    const current = local.read(key);
    if (!current && remote) {
      local.write(key, remote);
    }
    return current ?? remote;
  }

  function backfill(
    key: string,
    image: Blob,
    url: string,
    resource: ImageResource | undefined,
    replace?: boolean,
  ): void {
    local.write(key, image);
    if (sync && resource) {
      queue.enqueue(key, image.size, () => sync.write(resource, image, url, replace));
    }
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
      key,
      image: result.image,
      cache() {
        if (!saved && !signal.aborted) {
          saved = true;
          backfill(key, result.image, result.url, resource, source.recovering);
        }
      },
    };
  }

  function readerResource(href: string) {
    const address = rules.address(href);
    const resource =
      address?.page && address.site === site ? { kind: "reader" as const, site, pageHref: href } : undefined;
    const key = address?.page ? [address.site, address.galleryId, address.page].join("/") : href;
    return { key, resource };
  }

  async function galleryResource(image: string, galleryPageHref?: string) {
    const source = new URL(image);
    source.hash = "";
    const asset = await rules.imageKey(source.href);
    const address = galleryPageHref && rules.address(galleryPageHref);
    const resource: ImageResource | undefined = !galleryPageHref
      ? { kind: "cover", site, imageKey: asset }
      : address && !address.page && address.site === site
        ? { kind: "thumbnail", site, pageHref: galleryPageHref, imageKey: asset }
        : undefined;
    const key =
      resource?.kind === "cover"
        ? [site, "cover", asset].join("/")
        : address && resource
          ? [site, "gallery", address.galleryId, "thumbnails", address.batch, asset].join("/")
          : JSON.stringify([galleryPageHref, source.href]);
    return { key, resource, source };
  }

  const loadReaderImage: ReaderImageLoader = async (frame, signal, onOrigin) => {
    if (signal.aborted) {
      return undefined;
    }
    const { key, resource } = readerResource(frame.href);
    if (!frame.recovering) {
      const cached = await read(key, signal, resource);
      if (cached) {
        return { key, image: cached };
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
    const { key, resource, source } = await galleryResource(image, galleryPageHref);
    const cached = await read(key, signal, resource);
    return cached ? { key, image: cached } : download({ image: source.href }, key, signal, resource);
  };
  return {
    loadReaderImage: shareReaderImages(loadReaderImage),
    loadGalleryImage: shareGalleryImageLoads(loadGalleryImage),
    async reloadGalleryImage(image: string, signal: AbortSignal, galleryPageHref?: string) {
      const { key, resource, source } = await galleryResource(image, galleryPageHref);
      return download({ image: source.href, recovering: true }, key, signal, resource);
    },
    clear: local.clear,
    settle: queue.settle,
    readerResource,
    galleryResource,
  };
}
