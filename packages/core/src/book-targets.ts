import type { BookCounts, BookScope, BookInventory } from "./types/book-cache";
import type { Thumbnail } from "./types/gallery";

/**
 * 可按页数或批次数量化的资源，封面单独按有无统计。
 */
export const bookResources = [
  "details",
  "thumbnails",
  "readers",
  "images",
] as const satisfies readonly (keyof BookCounts)[];

/**
 * 统一整本校验、百分比和明细表的目标。零表示数量未知，未启用的资源省略目标。
 *
 * @param inventory 当前统计所用的总页数、详情批次和封面信息。
 * @param scope 参与本次统计的同步范围，本机包括所有资源。
 * @return 各类资源的目标数量和是否要求封面。
 */
export function bookTargets(
  inventory: Pick<BookInventory, "pages" | "batches" | "hasCover">,
  scope: BookScope = "all",
) {
  const { pages, batches, hasCover } = inventory;
  const includePages = scope !== "images";
  const includeImages = scope !== "pages";
  return {
    details: includePages ? batches : undefined,
    readers: includePages ? pages : undefined,
    thumbnails: includeImages ? pages : undefined,
    images: includeImages ? pages : undefined,
    cover: includeImages && hasCover,
  };
}

/**
 * 用原站第一批缩略图推算页码对应的批次。
 *
 * @param first 首批缩略图。
 * @param index 目标页码，从一开始。
 * @return 从零开始的批次，无法定位时返回空值。
 */
export function thumbnailBatch(first: readonly Thumbnail[], index: number) {
  const size = first.at(-1)?.index;
  if (size && first[0]?.index === 1) {
    return Math.floor((index - 1) / size);
  }
}
