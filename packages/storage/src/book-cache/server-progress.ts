import { bookTargets } from "@better-eh/core";
import type { BookInventory, BookProgress, BookScope, ServerBookProgress } from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { coversBook } from "./inventory";

function validIndexes(value: unknown) {
  return (
    Array.isArray(value) &&
    value.every((index, i) => Number.isSafeInteger(index) && index > 0 && (!i || index > value[i - 1]))
  );
}

function validInventory(value: unknown): value is BookInventory {
  return Boolean(
    value &&
    typeof value === "object" &&
    "pages" in value &&
    typeof value.pages === "number" &&
    Number.isSafeInteger(value.pages) &&
    value.pages >= 0 &&
    "batches" in value &&
    typeof value.batches === "number" &&
    Number.isSafeInteger(value.batches) &&
    value.batches >= 0 &&
    "cover" in value &&
    typeof value.cover === "boolean" &&
    "hasCover" in value &&
    typeof value.hasCover === "boolean" &&
    "details" in value &&
    validIndexes(value.details) &&
    "thumbnails" in value &&
    validIndexes(value.thumbnails) &&
    "readers" in value &&
    validIndexes(value.readers) &&
    "images" in value &&
    validIndexes(value.images),
  );
}

/**
 * 以服务器整本清单为准，按当前设备开关统计有效页码。
 *
 * @param value 解密后的服务器资源清单。
 * @param progress 当前设备已知的画廊目标。
 * @param scope 当前设备的缓存同步范围。
 * @return 全部设备合并去重后的服务器进度。
 * @throws 服务器未返回有效的页码和批次时抛出。
 */
export function serverProgress(value: unknown, progress: BookProgress, scope: BookScope): ServerBookProgress {
  if (!validInventory(value)) {
    throw new Error(t("cache.server.invalidInventory"));
  }
  const inventory = {
    pages: value.pages || progress.gallery.pages,
    batches: value.batches || progress.batches,
    hasCover: value.hasCover || Boolean(progress.gallery.cover),
  };
  const target = bookTargets(inventory, scope);
  const within = (indexes: number[], total: number | undefined) =>
    total === undefined ? [] : indexes.filter((index) => !total || index <= total);
  const readers = within(value.readers, target.readers);
  const images = within(value.images, target.images);
  const server: ServerBookProgress = {
    details: within(value.details, target.details).length,
    readers: readers.length,
    thumbnails: within(value.thumbnails, target.thumbnails).length,
    images: images.length,
    pageIndex: { readers, images },
    cover: scope !== "pages" && value.cover,
    inventory,
    phase: "partial",
    checkedAt: Date.now(),
  };
  if (coversBook(progress, server, scope)) {
    server.phase = "verified";
  }
  return server;
}
