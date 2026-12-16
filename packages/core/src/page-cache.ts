import type { CacheRules } from "./types/cache";
import type { CachedPage } from "./types/page-cache";

// 页面缓存接口使用的外层密文类型。
export const pageCacheContentType = "application/vnd.better-eh.page-cache";

// 单份详情页或阅读页快照的字节上限。
export const maxCachedPageBytes = 1024 * 1024;

/**
 * 读取配对设备写入的页面快照。
 *
 * @param bytes 持久化后的页面快照。
 * @return 格式有效的快照，损坏或不支持的版本返回空值。
 */
export function decodeCachedPage(bytes: Uint8Array): CachedPage | undefined {
  if (!bytes.length || bytes.length > maxCachedPageBytes) {
    return undefined;
  }
  try {
    const entry = JSON.parse(new TextDecoder().decode(bytes));
    const page = entry?.page;
    if (typeof entry?.url !== "string" || typeof page?.title !== "string") {
      return undefined;
    }
    if (
      (page.kind === "gallery" &&
        typeof page.href === "string" &&
        Number.isSafeInteger(page.pages) &&
        Array.isArray(page.tags) &&
        Array.isArray(page.thumbnails) &&
        (page.favorite === undefined ||
          (page.favorite &&
            typeof page.favorite.saved === "boolean" &&
            (page.favorite.href === undefined || typeof page.favorite.href === "string")))) ||
      (page.kind === "reader" &&
        typeof page.image === "string" &&
        Number.isSafeInteger(page.index) &&
        Number.isSafeInteger(page.total) &&
        (page.frames === undefined || Array.isArray(page.frames)))
    ) {
      return entry as CachedPage;
    }
  } catch {
    return undefined;
  }
}

/**
 * 生成与服务器落盘格式一致的详情快照和首批缩略图清单。
 *
 * @param entry 详情页或阅读页数据。
 * @param rules 当前注册的站点资源规则。
 * @return 用于存储和校验的页面字节，详情页另带缩略图清单。
 */
export async function encodeCacheFiles(entry: CachedPage, rules: CacheRules) {
  const { url, page } = entry;
  const encode = (value: object) => new TextEncoder().encode(JSON.stringify(value));
  if (page.kind === "reader") {
    return { snapshot: encode({ url, page }) };
  }
  const thumbnails = await Promise.all(
    page.thumbnails.map(async (thumbnail) => {
      const source = thumbnail?.image;
      let imageKey;
      if (typeof source === "string" && /^https?:\/\//i.test(source)) {
        imageKey = await rules.imageKey(source).catch(() => undefined);
      }
      return { ...thumbnail, imageKey };
    }),
  );
  return { snapshot: encode({ url, page: { ...page, thumbnails } }), manifest: encode({ url, thumbnails }) };
}

// 每批限制读盘数量及加密请求大小。
export const bookCheckBatchSize = 64;
