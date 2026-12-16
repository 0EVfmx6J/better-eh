import { bookResources, bookTargets } from "@better-eh/core";
import type { BookProgress, BookScope, CachedPage, ServerBookProgress } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import type { createImageCacheLoaders } from "../image-cache";
import type { BookAsset } from "../types/book-cache";

/**
 * 按本机或服务器已启用的范围判断整本资源是否齐全。
 *
 * @param progress 本机记录的目标分页及总页数。
 * @param counts 实际落盘或通过服务器校验的计数。
 * @param scope 需要覆盖的资源类型。
 * @return 所有需要的资源均已确认时返回真。
 */
export function coversBook(progress: BookProgress, counts: BookProgress | ServerBookProgress, scope: BookScope) {
  const inventory = "inventory" in counts ? counts.inventory : undefined;
  const target = bookTargets(
    {
      pages: inventory?.pages || progress.gallery.pages || 0,
      batches: inventory?.batches || progress.batches || 0,
      hasCover: Boolean(inventory?.hasCover || progress.gallery.cover),
    },
    scope,
  );
  return (
    (!target.cover || counts.cover) &&
    bookResources.every((key) => {
      const total = target[key];
      return total === undefined || (total > 0 && counts[key] === total);
    })
  );
}

/**
 * 只接受属于当前画廊的有效阅读页或连续的详情批次。
 *
 * @param entry 待持久化的原站快照。
 * @param href 画廊的规范地址。
 * @param rules 站点地址解析规则。
 * @return 快照可以计入缓存时返回真。
 */
export function validBookPage(entry: CachedPage, href: string, rules: CacheRules) {
  const { page, url } = entry;
  const gallery = rules.address(href);
  const address = rules.address(url);
  if (
    !address ||
    address.site !== location.hostname ||
    gallery?.site !== address.site ||
    gallery.page ||
    gallery.galleryId !== address.galleryId ||
    address.fullComments
  ) {
    return false;
  }
  if (page.kind === "reader") {
    return address.page === page.index && (!page.total || page.index <= page.total);
  }
  const start = page.thumbnails[0]?.index;
  if (address.page || !start || (address.batch === 1 && start !== 1) || (address.batch > 1 && start === 1)) {
    return false;
  }
  if (page.next) {
    const next = rules.address(page.next);
    if (
      next?.site !== address.site ||
      next.galleryId !== address.galleryId ||
      next.batch !== address.batch + 1 ||
      next.page
    ) {
      return false;
    }
  } else if (page.pages && page.thumbnails.at(-1)?.index !== page.pages) {
    return false;
  }
  return page.thumbnails.every((thumb, offset) => {
    const reader = rules.address(thumb.href);
    return Boolean(
      thumb.image &&
      thumb.index === start + offset &&
      reader?.site === address.site &&
      reader.galleryId === address.galleryId &&
      reader.page === thumb.index,
    );
  });
}

/**
 * 根据一份页面快照定位其图片，按实际缓存键合并同一批次的缩略图拼图。
 *
 * @param entry 所属阅读页或详情页。
 * @param images 站点图片缓存定位方法。
 * @param selected 选页时仅解析这些页用到的图片，拼图保留完整覆盖范围。
 * @return 每个图片文件的键、类型与覆盖页数。
 */
export async function bookAssets(
  entry: CachedPage,
  images: ReturnType<typeof createImageCacheLoaders>,
  selected?: ReadonlySet<number>,
) {
  const assets = new Map<string, BookAsset>();
  const { page, url } = entry;
  if (page.kind === "reader") {
    const { key, resource } = images.readerResource(url);
    if (resource) {
      assets.set(key, { key, resource, source: page.image, count: 1, counter: "images" });
    }
    return assets;
  }
  if (page.cover && !selected) {
    const { key, resource } = await images.galleryResource(page.cover);
    if (resource) {
      assets.set(key, { key, resource, source: page.cover, count: 1, counter: "cover" });
    }
  }
  const sources =
    selected && new Set(page.thumbnails.filter((thumb) => selected.has(thumb.index)).map((thumb) => thumb.image));
  for (const thumb of page.thumbnails) {
    if (!thumb.image || (sources && !sources.has(thumb.image))) {
      continue;
    }
    const { key, resource } = await images.galleryResource(thumb.image, thumb.galleryPageHref ?? url);
    const existing = assets.get(key);
    if (existing) {
      existing.count++;
      existing.indexes?.push(thumb.index);
    } else if (resource) {
      assets.set(key, { key, resource, source: thumb.image, indexes: [thumb.index], count: 1, counter: "thumbnails" });
    }
  }
  return assets;
}
