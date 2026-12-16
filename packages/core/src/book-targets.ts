import type { BookCounts, BookScope, BookInventory } from "./types/book-cache";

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
