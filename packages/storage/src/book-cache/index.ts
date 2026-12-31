import { SiteAccessError, thumbnailBatch } from "@better-eh/core";
import type {
  BookCache,
  BookProgress,
  CachedPage,
  PageLoader,
  ReadingGallery,
  SiteAdapter,
  Thumbnail,
} from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { t } from "@better-eh/core/messages";
import type { createImageCacheLoaders } from "../image-cache";
import { pageSnapshot } from "../page-cache";
import type { BookAsset } from "../types/book-cache";
import type { createBookDatabase } from "./database";
import { bookAssets } from "./inventory";
import type { createReadingCache } from "./reading";
import type { createBookSync } from "./sync";

type Database = ReturnType<typeof createBookDatabase>;
type Images = ReturnType<typeof createImageCacheLoaders>;
type ImageResult = Awaited<ReturnType<Images["loadReaderImage"]>>;
type BookSync = ReturnType<typeof createBookSync>;
type Report = Parameters<BookCache["save"]>[2];

function hasSyncResources(progress: BookProgress, scope: BookSync["scope"]) {
  return (
    (scope !== "images" && (progress.details > 0 || progress.readers > 0)) || (scope !== "pages" && progress.bytes > 0)
  );
}

async function reconcileBook(
  sync: BookSync,
  progress: BookProgress,
  signal: AbortSignal,
  report: Report,
  selected?: ReadonlySet<number>,
  interruption?: SiteAccessError,
) {
  try {
    await sync.reconcile(progress, signal, (server) => report(progress, server, undefined, interruption?.message), {
      selected,
    });
  } catch (error) {
    // 本轮没有完成复核，下次阅读需重新核对本机清单。
    sync.forget(progress.gallery.href);
    signal.throwIfAborted();
    if (!interruption) {
      throw error;
    }
    const reason = error instanceof Error ? error.message : t("cache.server.verifyError");
    throw new SiteAccessError(`${interruption.message} ${reason}`, interruption.rateLimit);
  }
  if (interruption) {
    throw interruption;
  }
}

/**
 * 仅在获取单个资源时容错。取消、站点访问限制和数据库异常仍交给任务处理。
 */
async function loadResource<T>(signal: AbortSignal, load: () => Promise<T>) {
  signal.throwIfAborted();
  try {
    return await load();
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SiteAccessError) {
      throw error;
    }
    return undefined;
  }
}

async function loadImage(signal: AbortSignal, load: () => Promise<ImageResult>) {
  return loadResource(signal, async () => {
    const result = await load();
    signal.throwIfAborted();
    if (!result) {
      return;
    }
    const image = new Image();
    const url = URL.createObjectURL(result.image);
    try {
      image.src = url;
      await image.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    signal.throwIfAborted();
    result.cache?.();
    return result;
  });
}

function createTask(
  db: Database,
  loader: PageLoader,
  images: Images,
  rules: CacheRules,
  progress: BookProgress,
  resuming: boolean,
  signal: AbortSignal,
  publish: Report,
  rebuild: boolean,
) {
  let current = progress;
  let activePage: number | undefined;
  function report(value: BookProgress) {
    current = value;
    publish(value, undefined, activePage);
  }

  const gallery = { ...progress.gallery };
  const address = rules.address(gallery.href);
  const thumbnails: Thumbnail[] = [];
  let retryDetail = resuming;
  let retryReader = resuming;
  const thumbnailKeys = new Map<number, string>();

  function checkAddress(href: string, index?: number) {
    const target = rules.address(href);
    if (
      !target ||
      target.site !== location.hostname ||
      target.galleryId !== address?.galleryId ||
      target.page !== index
    ) {
      throw new Error(t("cache.inventory.wrongGallery"));
    }
    return target;
  }

  async function saveImage(asset: BookAsset | undefined, image: NonNullable<ImageResult>) {
    if (asset?.key !== image.key) {
      throw new Error(t("cache.inventory.wrongImage"));
    }
    signal.throwIfAborted();
    const value = await db.saveImage(gallery.href, asset, image.image);
    if (!value) {
      throw new Error(t("cache.storage.removed"));
    }
    report(value);
  }

  async function detailEntry(href: string, batch: number, selected?: ReadonlySet<number>) {
    const saved = rebuild ? undefined : await db.getPage(gallery.href, href);
    const refresh =
      saved?.page.kind === "gallery" &&
      saved.page.thumbnails.some((thumb) => !thumb.image && (!selected || selected.has(thumb.index)));
    if (saved && !refresh) {
      return { entry: saved, refresh, saved: true };
    }
    const load = async () => pageSnapshot(await loader.load(href, signal, rebuild || refresh || retryDetail, 4));
    // 选页跨批次时，某一批请求失败只影响该批的目标页。
    const fetched = selected && (batch > 1 || saved) ? await loadResource(signal, load) : await load();
    retryDetail = false;
    return { entry: fetched ?? saved, refresh, saved: !fetched };
  }

  async function readDetail(href: string, batch: number, selected?: ReadonlySet<number>) {
    const { entry, refresh, saved } = await detailEntry(href, batch, selected);
    if (!entry && selected && batch > 1) {
      return;
    }
    if (entry?.page.kind !== "gallery" || checkAddress(entry.url).batch !== batch) {
      throw new Error(t("cache.inventory.batchError", { batch }));
    }
    const { page } = entry;
    if (batch === 1) {
      gallery.title = page.title;
      gallery.pages = page.pages || gallery.pages;
      gallery.cover = page.cover ?? gallery.cover;
    }
    if (!page.thumbnails.length) {
      throw new Error(t("cache.inventory.noBatchThumbs", { batch }));
    }
    for (const thumb of page.thumbnails) {
      if (selected && !selected.has(thumb.index)) {
        continue;
      }
      const index = selected ? thumb.index : thumbnails.length + 1;
      checkAddress(thumb.href, index);
      if (thumb.index !== index) {
        throw new Error(t("cache.inventory.missingThumbnail", { page: index }));
      }
      thumbnails.push(thumb);
    }
    if (page.next && checkAddress(page.next).batch !== batch + 1) {
      throw new Error(t("cache.inventory.nonconsecutive"));
    }
    if (!selected && !page.next && gallery.pages && thumbnails.length !== gallery.pages) {
      throw new Error(t("cache.inventory.thumbCount", { count: thumbnails.length, total: gallery.pages }));
    }
    if (!selected && !page.next) {
      gallery.pages = thumbnails.length;
    }
    signal.throwIfAborted();
    if (!saved) {
      report(await db.savePage(gallery, entry, refresh));
    }
    await saveGalleryImages(entry, batch, selected);
    return page;
  }

  async function saveGalleryImages(entry: CachedPage, batch: number, selected?: ReadonlySet<number>) {
    const assets = await bookAssets(entry, images, selected);
    for (const asset of assets.values()) {
      signal.throwIfAborted();
      for (const index of asset.indexes ?? []) {
        thumbnailKeys.set(index, asset.key);
      }
      if ((asset.counter === "cover" && batch !== 1) || (await db.hasImage(gallery.href, asset.key))) {
        continue;
      }
      const load = rebuild ? images.reloadGalleryImage : images.loadGalleryImage;
      const image = await loadImage(signal, () => load(asset.source, signal, asset.resource.pageHref));
      if (image) {
        await saveImage(asset, image);
      } else if (asset.indexes) {
        const failed = selected ? asset.indexes.filter((index) => selected.has(index)) : asset.indexes;
        report(await db.skip(gallery.href, "thumbnails", failed, asset.key));
      }
    }
  }

  async function readReader(thumb: Thumbnail, refresh: boolean) {
    const { href, index } = thumb;
    const saved = refresh ? undefined : await db.getPage(gallery.href, href);
    const reload = refresh || retryReader;
    if (!saved) {
      retryReader = false;
    }
    const result = await loadResource(signal, async () => {
      const entry = saved ?? pageSnapshot(await loader.load(href, signal, reload, 4));
      if (entry?.page.kind !== "reader" || entry.page.index !== index) {
        return;
      }
      checkAddress(entry.url, index);
      const page = entry.page;
      if (page.total && page.total !== gallery.pages) {
        return;
      }
      const frame = page.frames?.find((item) => item.index === index) ?? { href, index, image: page.image };
      checkAddress(frame.href, index);
      return { frame, entry, saved };
    });
    signal.throwIfAborted();
    if (result && !saved) {
      report(await db.savePage(gallery, result.entry, refresh));
    }
    return result;
  }

  async function saveReader(thumb: Thumbnail) {
    const reader = await readReader(thumb, rebuild);
    if (!reader) {
      return false;
    }
    const { frame, entry, saved } = reader;
    const asset = (await bookAssets(entry, images)).get(images.readerResource(frame.href).key);
    if (asset && (await db.hasImage(gallery.href, asset.key))) {
      return true;
    }
    let image = await loadImage(signal, () =>
      images.loadReaderImage(rebuild ? { ...frame, recovering: true } : frame, signal, undefined, () => 4),
    );
    if (!image && saved) {
      // 断点续传时旧的临时图址可能已失效，重新解析这一页再尝试一次。
      const fresh = await readReader(thumb, true);
      if (fresh) {
        image = await loadImage(signal, () =>
          images.loadReaderImage({ ...fresh.frame, recovering: true }, signal, undefined, () => 4),
        );
      }
    }
    if (image) {
      await saveImage(asset, image);
    }
    return Boolean(image);
  }

  async function cacheReader(thumb: Thumbnail) {
    signal.throwIfAborted();
    activePage = thumb.index;
    report(current);
    if (!(await saveReader(thumb))) {
      signal.throwIfAborted();
      report(await db.skip(gallery.href, "pages", [thumb.index], images.readerResource(thumb.href).key));
    }
  }

  async function saveSelected(selected: ReadonlySet<number>, batchUrl: SiteAdapter["galleryThumbnailPageUrl"]) {
    activePage = selected.values().next().value;
    report(current);
    // 与阅读器一样，用首批的实际数量定位指定页，跳过中间无关的详情批次。
    const first = await readDetail(gallery.href, 1, selected);
    const batches = new Set<number>();
    for (const index of selected) {
      if (!Number.isSafeInteger(index) || index < 1 || (gallery.pages && index > gallery.pages)) {
        throw new Error(t("cache.inventory.outOfRange"));
      }
      const batch = first && thumbnailBatch(first.thumbnails, index);
      if (batch === undefined) {
        throw new Error(t("cache.inventory.locatePages"));
      }
      if (batch) {
        batches.add(batch);
      }
    }
    if (batchUrl) {
      for (const batch of batches) {
        signal.throwIfAborted();
        await readDetail(batchUrl(new URL(gallery.href), batch), batch + 1, selected);
      }
    }
    const byIndex = new Map(thumbnails.map((thumb) => [thumb.index, thumb]));
    for (const index of selected) {
      signal.throwIfAborted();
      const thumb = byIndex.get(index);
      if (!thumb) {
        report(await db.skip(gallery.href, "pages", [index]));
        continue;
      }
      if (!thumbnailKeys.has(index)) {
        report(await db.skip(gallery.href, "thumbnails", [index]));
      }
      await cacheReader(thumb);
    }
    // 未选择的页码既不算失败，也不能用选中页数覆盖整本缩略图数量。
    return db.latest(gallery.href);
  }

  async function saveAll() {
    let href: string | undefined = gallery.href;
    let batch = 0;
    while (href) {
      signal.throwIfAborted();
      href = (await readDetail(href, ++batch))?.next;
    }
    for (const thumb of thumbnails) {
      await cacheReader(thumb);
    }
    signal.throwIfAborted();
    return db.finish(gallery.href, thumbnails, thumbnailKeys, images.readerResource);
  }

  return { saveAll, saveSelected };
}

/**
 * 使用现有的页面请求队列和图片加载器保存画廊。
 *
 * @param db 同源持久化存储。
 * @param loader 站内导航使用的页面加载器。
 * @param images 读取封面、缩略图和正文的图片加载器。
 * @param rules 验证批次和阅读页归属的站点规则。
 * @param reading 浏览过程中收集的资源和校验任务。
 * @param batchUrl 站点定位指定缩略图批次的地址规则。
 * @param sync 启用共享缓存后核对并补传本机资源的操作。
 * @param settlePages 等待本画廊的页面后台回填完成。
 * @return 支持中断后继续的整本缓存操作。
 */
export function createBookCache(
  db: Database,
  loader: PageLoader,
  images: Images,
  rules: CacheRules,
  reading: ReturnType<typeof createReadingCache>,
  batchUrl: SiteAdapter["galleryThumbnailPageUrl"],
  sync?: BookSync,
  settlePages?: (matches: (key: string) => boolean) => Promise<void>,
): BookCache {
  async function prepareRebuild(gallery: ReadingGallery, signal: AbortSignal) {
    const address = rules.address(gallery.href);
    if (!address || address.site !== location.hostname || address.page || address.fullComments || address.batch !== 1) {
      throw new Error(t("cache.storage.invalidUrl"));
    }
    const { site, galleryId } = address;
    const prefix = `${site}/gallery/${galleryId}/`;
    const cover = gallery.cover && (await images.galleryResource(gallery.cover)).key;
    const matches = (key: string) => key.startsWith(prefix) || key.startsWith(`${site}/${galleryId}/`) || key === cover;
    await Promise.all([settlePages?.(matches), images.settle(matches)]);
    signal.throwIfAborted();
    await sync?.clear(gallery.href, signal);
    signal.throwIfAborted();
    images.clear(matches);
    for (const kind of ["gallery", "reader"] as const) {
      loader.cache.update(kind, (entry) => {
        const page = rules.address(entry.url);
        return page?.site === site && page.galleryId === galleryId ? undefined : entry;
      });
    }
  }

  async function exclusive(href: string, task: () => Promise<void>) {
    if (!navigator.locks) {
      return task();
    }
    await navigator.locks.request("better-eh-book:" + href, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        throw new Error(t("cache.storage.otherTab"));
      }
      await task();
    });
  }

  return {
    serverScope: sync?.scope,
    subscribe: reading.subscribe,
    onPageSaved: db.onPageSaved,
    readerFailed: reading.readerFailed,
    pageIndex: (href, thumbnails) => db.pageIndex(href, thumbnails, images.readerResource),
    inspect: sync?.inspect,
    list: async () => db.list(await sync?.connection),
    remove: (href) =>
      exclusive(href, async () => {
        await reading.clear(href);
        await db.remove(href);
      }),
    save: (gallery, signal, report, selection, rebuild = false) =>
      exclusive(gallery.href, async () => {
        await reading.pause(gallery.href, rebuild);
        let current: BookProgress | undefined;
        let fullCheckStarted = false;
        let interruption: SiteAccessError | undefined;
        try {
          signal.throwIfAborted();
          const selected = selection && new Set(selection);
          if (selected?.size === 0) {
            return;
          }
          if (rebuild) {
            await prepareRebuild(gallery, signal);
          }
          const { progress, resuming } = await db.start(gallery, Boolean(selected), rebuild);
          report(progress);
          current = progress;
          if (!progress.complete) {
            const publish: Report = (value, server, activePage) => {
              current = value;
              report(value, server, activePage);
            };
            const task = createTask(db, loader, images, rules, progress, resuming, signal, publish, rebuild);
            try {
              current = selected ? await task.saveSelected(selected, batchUrl) : await task.saveAll();
            } catch (error) {
              signal.throwIfAborted();
              if (
                selected ||
                !sync ||
                !(error instanceof SiteAccessError) ||
                !error.rateLimit ||
                !hasSyncResources(current, sync.scope)
              ) {
                throw error;
              }
              // 原站限流只中断下载。保留未完成标记，按本机已落盘的清单补传。
              interruption = error;
            }
            report(current);
          }
          signal.throwIfAborted();
          if (sync) {
            fullCheckStarted = !selected;
            await reconcileBook(sync, current, signal, report, selected, interruption);
          }
        } finally {
          reading.resume(gallery.href, current, fullCheckStarted);
        }
      }),
  };
}
