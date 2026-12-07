import type { GalleryImageLoader, OriginImageLoader, ReaderFrame, ReaderImageLoader } from "@better-eh/core";
import { createLocalImageCache } from "./local";
import { downloadImage } from "./origin";
import { shareGalleryImageLoads } from "./share-gallery-image-loads";
import { createImageSync } from "./sync";

function readerImageKey(frame: ReaderFrame, variant: "reader" | "original"): string {
  const page = new URL(frame.href);
  return page.origin + page.pathname.replace(/\/$/, "") + " " + variant;
}

/**
 * 创建共用同步图片缓存的正文和画廊图片加载器。
 *
 * @param loadOrigin 从原站读取图片字节的方法。
 * @param sync 可选的远程图片缓存。
 * @return 提供缓存读取和回填的加载函数。
 */
export function createImageCacheLoaders(loadOrigin: OriginImageLoader, sync?: ReturnType<typeof createImageSync>) {
  const local = createLocalImageCache();
  const writes = new Map<string, Promise<void>>();

  async function read(primary: string, signal: AbortSignal, alternate?: string): Promise<Blob | undefined> {
    const pending = writes.get(primary);
    if (pending) {
      await pending;
      signal.throwIfAborted();
    }
    const found = local.read(primary) ?? (alternate ? local.read(alternate) : undefined);
    if (found || !sync) {
      return found;
    }
    const remote = (await sync.read(primary, signal)) ?? (alternate ? await sync.read(alternate, signal) : undefined);
    signal.throwIfAborted();
    if (remote) {
      local.write(primary, remote);
    }
    return remote;
  }

  function backfill(key: string, image: Blob, replace?: boolean): void {
    if (!sync) {
      local.write(key, image);
      return;
    }
    const previous = writes.get(key) ?? Promise.resolve();
    const write = previous.then(async () => {
      await sync.write(key, image, replace).catch(() => undefined);
      local.write(key, image);
      if (writes.get(key) === write) {
        writes.delete(key);
      }
    });
    writes.set(key, write);
  }

  async function download(source: Parameters<OriginImageLoader>[0], key: string, signal: AbortSignal) {
    const image = await downloadImage(loadOrigin, source, signal);
    if (!image) {
      return undefined;
    }
    let saved = false;
    return {
      image,
      cache() {
        if (!saved) {
          saved = true;
          backfill(key, image, source.recovering);
        }
      },
    };
  }

  const loadReaderImage: ReaderImageLoader = async (frame, signal, onOrigin) => {
    if (signal.aborted) {
      return undefined;
    }
    const key = readerImageKey(frame, "reader");
    if (!frame.recovering) {
      const originalKey = frame.originalHref ? readerImageKey(frame, "original") : undefined;
      const cached = await read(key, signal, originalKey);
      if (cached) {
        return { image: cached };
      }
    }

    signal.throwIfAborted();
    onOrigin?.();
    return download(frame, key, signal);
  };

  const loadGalleryImage: GalleryImageLoader = async (image, signal) => {
    if (signal.aborted) {
      return undefined;
    }
    const source = new URL(image);
    source.hash = "";
    const key = "gallery " + source.href;
    const cached = await read(key, signal);
    return cached ? { image: cached } : download({ image: source.href }, key, signal);
  };
  return { loadReaderImage, loadGalleryImage: shareGalleryImageLoads(loadGalleryImage) };
}
