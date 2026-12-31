import type { BookInventory, BookScope, GalleryPage } from "@better-eh/core";
import { decodeCachedPage, encodeCacheFiles } from "@better-eh/core/page-cache";
import type { CacheIndex } from "../repository/cache-index.ts";
import { cacheRules } from "../sites.ts";
import { pageCachePath } from "./cache-path.ts";

interface Files {
  /**
   * 按画廊定位实际存在的文件及图片关联。
   */
  index: CacheIndex;
  /**
   * 读取并验证页面或首批清单。
   */
  read: (key: string) => Promise<Buffer | undefined>;
  /**
   * 返回有效阅读页报告的总页数，零表示未知。
   */
  readerTotal: (key: string, page: number) => Promise<number | undefined>;
  /**
   * 检查图片文件与上次写入的摘要。
   */
  image: (key: string) => Promise<boolean>;
}

type Detail = Pick<GalleryPage, "thumbnails">;

function sorted(indexes: Set<number>, limit: number) {
  return [...indexes].filter((n) => !limit || n <= limit).sort((a, b) => a - b);
}

async function detail(files: Files, key: string) {
  const bytes = await files.read(key);
  const entry = bytes && decodeCachedPage(bytes);
  if (!entry || entry.page.kind !== "gallery" || !entry.page.thumbnails.length) {
    return;
  }
  const path = pageCachePath(entry.url);
  if (path?.name !== key || path.address.fullComments) {
    return;
  }
  if (path.thumbnails) {
    const manifest = await files.read(path.thumbnails);
    const expected = (await encodeCacheFiles(entry, cacheRules)).manifest;
    if (!manifest || !expected || !manifest.equals(expected)) {
      return;
    }
  }
  return { batch: path.address.batch, page: entry.page };
}

async function mapThumbnails(page: Detail, gallery: string, batch: number) {
  const assets = new Map<string, number[]>();
  for (const thumb of page.thumbnails) {
    const address = thumb && cacheRules.address(thumb.href);
    if (
      !address ||
      `${address.site}/gallery/${address.galleryId}` !== gallery ||
      !address.page ||
      address.page !== thumb.index ||
      typeof thumb.image !== "string"
    ) {
      continue;
    }
    const asset = await cacheRules.imageKey(thumb.image).catch(() => undefined);
    if (asset) {
      const key = `${gallery}/thumbnails/${batch}/${asset}`;
      const indexes = assets.get(key) ?? [];
      indexes.push(thumb.index);
      assets.set(key, indexes);
    }
  }
  return assets;
}

async function collectDetails(files: Files, gallery: string, keys: string[], scope: BookScope, result: BookInventory) {
  const batches = new Map<number, Map<string, number[]>>();
  let coverKey: string | undefined;
  for (const key of keys) {
    const path = key.slice(gallery.length + 1);
    if (path !== "gallery.json" && !/^thumbnails\/(?!1\/)\d+\/page\.json$/.test(path)) {
      continue;
    }
    const saved = await detail(files, key);
    if (!saved) {
      continue;
    }
    const { page, batch } = saved;
    const last = page.thumbnails.at(-1)?.index;
    if (batch === 1 || !result.pages) {
      result.pages = page.pages || (!page.next && last) || 0;
    }
    if (!page.next) {
      result.batches = batch;
    } else if (batch === 1 && !result.batches) {
      result.batches = Math.max(2, Math.ceil(result.pages / page.thumbnails.length));
    }
    if (scope !== "images") {
      result.details.push(batch);
    }
    if (scope !== "pages") {
      batches.set(batch, await mapThumbnails(page, gallery, batch));
      if (page.cover && (batch === 1 || !coverKey)) {
        const asset = await cacheRules.imageKey(page.cover).catch(() => undefined);
        if (asset) {
          coverKey = `${gallery.split("/")[0]}/cover/${asset}`;
        }
      }
    }
  }
  return { batches, coverKey };
}

async function collectImages(
  files: Files,
  gallery: string,
  keys: string[],
  result: BookInventory,
  { batches, coverKey }: Awaited<ReturnType<typeof collectDetails>>,
) {
  const thumbnails = new Set<number>();
  const images = new Set<number>();
  for (const key of keys) {
    const path = key.slice(gallery.length + 1);
    const reader = /^reader\/(\d+)\/image$/.exec(path);
    if (reader && (await files.image(key))) {
      images.add(Number(reader[1]));
    }
    const thumbnail = /^thumbnails\/(\d+)\/[^/.]+$/.exec(path);
    if (thumbnail) {
      const batch = batches.get(Number(thumbnail[1]));
      const indexes = batch ? batch.get(key) : files.index.file(key)?.indexes;
      if (indexes?.length && (await files.image(key))) {
        for (const index of indexes) {
          thumbnails.add(index);
        }
      }
    }
  }
  const cover = coverKey ?? files.index.cover(gallery);
  result.hasCover = Boolean(cover);
  result.cover = Boolean(cover && (await files.image(cover)));
  if (cover && result.cover) {
    files.index.setCover(gallery, cover);
  }
  result.thumbnails = sorted(thumbnails, result.pages);
  result.images = sorted(images, result.pages);
}

/**
 * 从当前画廊的文件索引汇总全部设备已写入的资源，逐页去重。
 *
 * @param files 当前串行缓存事务的文件读取方法。
 * @param gallery 已验证的站点与画廊编号组成的逻辑前缀。
 * @param scope 本次请求启用的页面与图片范围。
 * @return 有效资源的批次、页码及已知的画廊规模。
 */
export async function bookInventory(files: Files, gallery: string, scope: BookScope): Promise<BookInventory> {
  const keys = [...files.index.keys(gallery)];
  const result: BookInventory = {
    pages: 0,
    batches: 0,
    hasCover: false,
    cover: false,
    details: [],
    readers: [],
    thumbnails: [],
    images: [],
  };
  const mapping = await collectDetails(files, gallery, keys, scope, result);
  if (scope !== "images") {
    const readers = new Set<number>();
    for (const key of keys) {
      const match = /\/reader\/(\d+)\/page\.json$/.exec(key);
      if (match) {
        const page = Number(match[1]);
        const total = await files.readerTotal(key, page);
        if (total !== undefined) {
          result.pages ||= total;
          readers.add(page);
        }
      }
    }
    result.readers = sorted(readers, result.pages);
    result.details = sorted(new Set(result.details), result.batches);
  }
  if (scope !== "pages") {
    await collectImages(files, gallery, keys, result, mapping);
  }
  return result;
}
