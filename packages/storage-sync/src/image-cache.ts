import type { GalleryImageLoader, OriginImageLoader, ReaderFrame, ReaderImageLoader } from "@better-eh/core";
import {
  cachedImageExtension,
  cachedImageType,
  imageCacheContentType,
  maxCachedImageBytes,
} from "@better-eh/core/image-cache";
import { createSyncRequest } from "@better-eh/core/sync-crypto";
import { shareGalleryImageLoads } from "./share-gallery-image-loads";

interface CacheRequest {
  /**
   * 读写图片缓存的操作。
   */
  action: "get" | "put";
  /**
   * 阅读页的缓存索引。
   */
  key: string;
  /**
   * 允许成功恢复的图片覆盖已有缓存。
   */
  replace?: true;
}

function readerImageKey(frame: ReaderFrame, variant: "reader" | "original"): Promise<string> {
  const page = new URL(frame.href);
  return imageKey(page.origin + page.pathname.replace(/\/$/, "") + " " + variant);
}

async function imageKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * 创建共用同步图片缓存的正文和画廊图片加载器。
 *
 * @param endpoint 同步接口地址。
 * @param pairingCode 同步配对码。
 * @param loadOrigin 从原站读取图片字节的方法。
 * @return 提供缓存读取和回填的加载函数。
 */
export function createImageCacheLoaders(endpoint: string, pairingCode: string, loadOrigin: OriginImageLoader) {
  const url = new URL("image-cache", endpoint);
  let available = true;

  async function exchange(payload: CacheRequest, signal?: AbortSignal, bytes?: Uint8Array) {
    signal?.throwIfAborted();
    const request = await createSyncRequest(pairingCode, payload, bytes);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = setTimeout(abort, payload.action === "get" ? 5000 : 30_000);
    signal?.addEventListener("abort", abort, { once: true });
    try {
      signal?.throwIfAborted();
      const response = await fetch(url, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": imageCacheContentType },
        body: request.body,
        signal: controller.signal,
      });
      if (response.status === 404) {
        available = false;
      }
      if (response.ok) {
        return await request.openResponseWithBytes(new Uint8Array(await response.arrayBuffer()));
      }
    } finally {
      signal?.removeEventListener("abort", abort);
      clearTimeout(timeout);
    }
  }

  async function read(key: string, signal: AbortSignal) {
    const reply = await exchange({ action: "get", key }, signal);
    const data = reply?.data;
    const status = data && typeof data === "object" && "status" in data ? data.status : undefined;
    if (status === 200 && reply?.bytes && reply.bytes.length <= maxCachedImageBytes) {
      const extension = cachedImageExtension(reply.bytes);
      if (extension) {
        return { image: new Blob([reply.bytes], { type: cachedImageType(extension) }), miss: false };
      }
    }
    return { miss: status === 404 };
  }

  async function download(source: Parameters<OriginImageLoader>[0], key: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const origin = await loadOrigin(source, signal);
    if (!origin || origin.size > maxCachedImageBytes || signal.aborted) {
      return undefined;
    }
    const bytes = new Uint8Array(await origin.arrayBuffer());
    const extension = cachedImageExtension(bytes);
    if (!extension) {
      return undefined;
    }
    let saved = false;
    return {
      image: new Blob([bytes], { type: cachedImageType(extension) }),
      cache() {
        if (!saved) {
          saved = true;
          void exchange({ action: "put", key, replace: source.recovering ? true : undefined }, undefined, bytes).catch(
            () => undefined,
          );
        }
      },
    };
  }

  const loadReaderImage: ReaderImageLoader = async (frame, signal, onOrigin) => {
    if (!available || signal.aborted) {
      return undefined;
    }
    const key = await readerImageKey(frame, "reader");
    if (!frame.recovering) {
      const cached = await read(key, signal);
      if (!cached.miss) {
        return cached.image && { image: cached.image };
      }
      if (frame.originalHref) {
        // 早期版本把原图写到了独立的键。
        const original = await read(await readerImageKey(frame, "original"), signal);
        if (original.image) {
          return { image: original.image };
        }
      }
    }

    signal.throwIfAborted();
    onOrigin?.();
    return download(frame, key, signal);
  };

  const loadGalleryImage: GalleryImageLoader = async (image, signal) => {
    if (!available || signal.aborted) {
      return undefined;
    }
    const source = new URL(image);
    source.hash = "";
    const key = await imageKey("gallery " + source.href);
    const cached = await read(key, signal);
    return cached.miss ? download({ image: source.href }, key, signal) : cached.image && { image: cached.image };
  };
  return { loadReaderImage, loadGalleryImage: shareGalleryImageLoads(loadGalleryImage) };
}
