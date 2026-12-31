import type {
  BookCounts,
  BookProgress,
  BookScope,
  CachedPage,
  ServerBookProgress,
  SyncFeatures,
} from "@better-eh/core";
import { cacheDigest, pageCacheNames, type CacheRules } from "@better-eh/core/cache";
import { imageCacheContentType } from "@better-eh/core/image-cache";
import { t } from "@better-eh/core/messages";
import { bookCheckBatchSize, encodeCacheFiles, pageCacheContentType } from "@better-eh/core/page-cache";
import { createCacheTransport } from "../cache-transport";
import type { createImageCacheLoaders } from "../image-cache";
import type { BookResource } from "../types/book-cache";
import type { createBookDatabase } from "./database";
import { bookAssets, coversBook } from "./inventory";
import { serverProgress } from "./server-progress";

type Database = ReturnType<typeof createBookDatabase>;
type Images = ReturnType<typeof createImageCacheLoaders>;
type ImageSource = Pick<Awaited<ReturnType<Images["galleryResource"]>>, "key" | "resource">;

interface PageResource {
  /**
   * 使用页面缓存的资源类型。
   */
  kind: "page";
  /**
   * 详情或阅读页的站内地址。
   */
  pageHref: string;
}

interface BookItem {
  /**
   * 同一页重新解析或同一图片替换时覆盖之前的确认。
   */
  key: string;
  /**
   * 进度栏与一份资源对应的逻辑页数。
   */
  counter: keyof BookCounts | "cover";
  /**
   * 拼图按覆盖页数计数。
   */
  count: number;
  /**
   * 仅发送资源定位信息和内容摘要。
   */
  check: {
    /**
     * 服务器复用已有的页面和图片定位规则。
     */
    resource: NonNullable<ImageSource["resource"]> | PageResource;
    /**
     * 主文件摘要。
     */
    digest: string;
    /**
     * 首批缩略图清单的摘要。
     */
    manifest?: string;
  };
  /**
   * 只在需要补传图片时按键取回字节。
   */
  imageKey?: string;
  /**
   * 单独同步图片时需要随校验提交的封面或缩略图归属。
   */
  galleryHref?: string;
  /**
   * 本张图片覆盖的实际缩略图页码。
   */
  indexes?: number[];
}

interface Connection {
  /**
   * 配对服务的同步接口地址。
   */
  endpoint: string;
  /**
   * 当前设备的配对材料。
   */
  pairingCode: string;
  /**
   * 按设备设置限定上传和校验范围。
   */
  features: SyncFeatures;
}

function checkStatus(data: unknown) {
  if (!data || typeof data !== "object" || !("status" in data)) {
    throw new Error(t("cache.server.noAck"));
  }
  if (data.status === 413) {
    throw new Error(t("cache.server.limit"));
  }
  if (data.status !== 200) {
    throw new Error(t("cache.server.rejected", { code: data.status }));
  }
  return data;
}

function markSaved(server: ServerBookProgress, item: BookItem) {
  if (item.counter === "cover") {
    server.cover = true;
  } else {
    server[item.counter] += item.count;
  }
}

function imageData(record: Awaited<ReturnType<Database["getImage"]>>) {
  if (!record?.bytes.byteLength) {
    throw new Error(t("cache.storage.missingImage"));
  }
  return new Uint8Array(record.bytes);
}

async function pageItem(entry: CachedPage, rules: CacheRules): Promise<BookItem> {
  const address = rules.address(entry.url);
  if (!address) {
    throw new Error(t("cache.storage.invalidUrl"));
  }
  const { snapshot, manifest } = await encodeCacheFiles(entry, rules);
  return {
    key: pageCacheNames(address).name,
    counter: entry.page.kind === "reader" ? "readers" : "details",
    count: 1,
    check: {
      resource: { kind: "page", pageHref: entry.url },
      digest: await cacheDigest(snapshot),
      manifest: manifest && pageCacheNames(address).thumbnails ? await cacheDigest(manifest) : undefined,
    },
  };
}

interface SyncOptions {
  /**
   * 连续浏览时自上次校验起的资源变更。
   */
  changes?: Iterable<BookResource>;
  /**
   * 主动选页时只校验指定页及关联的详情和拼图。
   */
  selected?: ReadonlySet<number>;
}

async function inventory(
  db: Database,
  loaders: Images,
  href: string,
  scope: BookScope,
  signal: AbortSignal,
  selected?: ReadonlySet<number>,
) {
  const { pages, images } = await db.inventory(href);
  const resources: BookResource[] = [];
  for (const entry of pages) {
    signal.throwIfAborted();
    const { page } = entry;
    if (
      selected &&
      !(page.kind === "reader" ? selected.has(page.index) : page.thumbnails.some((thumb) => selected.has(thumb.index)))
    ) {
      continue;
    }
    if (scope !== "images") {
      resources.push(entry);
    }
    if (scope !== "pages") {
      for (const asset of (await bookAssets(entry, loaders, selected)).values()) {
        if (images.delete(asset.key)) {
          resources.push(asset);
        }
      }
    }
  }
  return resources;
}

async function bookItems(
  db: Database,
  rules: CacheRules,
  href: string,
  resources: Iterable<BookResource>,
  scope: BookScope,
  signal: AbortSignal,
) {
  const items = new Map<string, BookItem>();
  for (const resource of resources) {
    signal.throwIfAborted();
    if ("page" in resource ? scope === "images" : scope === "pages") {
      continue;
    }
    if ("page" in resource) {
      const item = await pageItem(resource, rules);
      items.set(item.key, item);
    } else {
      const { counter, count, key } = resource;
      const bytes = imageData(await db.getImage(href, key));
      const check = { resource: resource.resource, digest: await cacheDigest(bytes) };
      items.set(key, {
        key,
        counter,
        count,
        check,
        imageKey: key,
        galleryHref: counter === "cover" ? href : undefined,
        indexes: resource.indexes,
      });
    }
  }
  return [...items.values()];
}

function counts(items: Iterable<BookItem>, phase: ServerBookProgress["phase"]) {
  const server: ServerBookProgress = { details: 0, thumbnails: 0, readers: 0, images: 0, cover: false, phase };
  for (const item of items) {
    markSaved(server, item);
  }
  return server;
}

/**
 * 从本机整本缓存生成校验清单，按需补传，再核对服务器实际文件。
 *
 * @param options 已启用至少一项缓存的同步连接。
 * @param db 当前站点的整本缓存数据库。
 * @param loaders 与阅读界面共用的资源定位方法。
 * @param rules 站点缓存键规则。
 * @return 校验范围与整本校验入口。
 */
export function createBookSync(
  { endpoint, pairingCode, features }: Connection,
  db: Database,
  loaders: Images,
  rules: CacheRules,
) {
  const scope: BookScope = features.pageCache && features.imageCache ? "all" : features.pageCache ? "pages" : "images";
  const connection = cacheDigest(new TextEncoder().encode(JSON.stringify([endpoint, pairingCode, scope])));
  const confirmed = new Map<string, Map<string, BookItem>>();
  const check = createCacheTransport(new URL("book-cache", endpoint), pairingCode, pageCacheContentType, false);
  const putPage = createCacheTransport(new URL("page-cache", endpoint), pairingCode, pageCacheContentType, false);
  const putImage = createCacheTransport(new URL("image-cache", endpoint), pairingCode, imageCacheContentType, false);

  async function upload(href: string, { check, imageKey }: BookItem, signal: AbortSignal) {
    const { resource } = check;
    if (resource.kind === "page") {
      const entry = await db.getPage(href, resource.pageHref);
      if (!entry) {
        throw new Error(t("cache.storage.missingPage"));
      }
      const bytes = new TextEncoder().encode(JSON.stringify({ url: entry.url, page: entry.page }));
      const reply = await putPage({ action: "put", pageHref: entry.url }, 15_000, signal, bytes);
      checkStatus(reply?.data);
      return;
    }
    const bytes = imageData(imageKey ? await db.getImage(href, imageKey) : undefined);
    const target = { ...resource, imageKey: resource.imageKey ?? check.digest };
    const reply = await putImage({ action: "put", resource: target, replace: true }, 30_000, signal, bytes);
    checkStatus(reply?.data);
  }

  async function query(progress: BookProgress, signal: AbortSignal) {
    const payload = { action: "inventory", galleryHref: progress.gallery.href, scope };
    const response = await check(payload, 30_000, signal);
    const data = response?.data;
    // 旧版本仅支持 check，保留原有校验结果并明确显示统计范围。
    if (data && typeof data === "object" && "status" in data && data.status === 400) {
      return;
    }
    const result = checkStatus(data);
    return serverProgress("inventory" in result ? result.inventory : undefined, progress, scope);
  }

  async function clear(galleryHref: string, signal: AbortSignal) {
    const target = { galleryHref, scope };
    try {
      const snapshot = await check({ ...target, action: "inventory" }, 30_000, signal);
      const data = checkStatus(snapshot?.data);
      if (!("revision" in data) || typeof data.revision !== "string") {
        throw new Error(t("cache.server.badVerification"));
      }
      const result = await check({ ...target, action: "clear", revision: data.revision }, 60_000, signal);
      const reply = checkStatus(result?.data);
      if (!("cleared" in reply) || reply.cleared !== true) {
        throw new Error(t("cache.server.noAck"));
      }
      confirmed.delete(galleryHref);
    } catch {
      signal.throwIfAborted();
      throw new Error(t("cache.server.clearFailed"));
    }
  }

  async function inspect(progress: BookProgress, signal: AbortSignal) {
    const server = await query(progress, signal);
    signal.throwIfAborted();
    if (server) {
      await db.confirm(progress, await connection, scope, server);
    }
    return server;
  }

  async function checkBatch(batch: BookItem[], signal: AbortSignal) {
    const items = batch.map(({ check, galleryHref, indexes }) => ({
      ...check,
      resource: { ...check.resource, galleryHref, indexes },
    }));
    const response = await check({ action: "check", items }, 30_000, signal);
    const data = response?.data;
    if (
      data &&
      typeof data === "object" &&
      "status" in data &&
      data.status === 400 &&
      batch.some((item) => item.galleryHref || item.indexes)
    ) {
      const legacy = await check({ action: "check", items: batch.map((item) => item.check) }, 30_000, signal);
      return checkStatus(legacy?.data);
    }
    return checkStatus(data);
  }

  async function checkItems(items: BookItem[], signal: AbortSignal) {
    const missing: BookItem[] = [];
    let revision: string | undefined;
    for (let start = 0; start < items.length; start += bookCheckBatchSize) {
      signal.throwIfAborted();
      const batch = items.slice(start, start + bookCheckBatchSize);
      const data = await checkBatch(batch, signal);
      if (
        !("revision" in data) ||
        typeof data.revision !== "string" ||
        !data.revision ||
        !("missing" in data) ||
        !Array.isArray(data.missing)
      ) {
        throw new Error(t("cache.server.badVerification"));
      }
      if (revision && revision !== data.revision) {
        return undefined;
      }
      revision = data.revision;
      for (const index of data.missing) {
        if (typeof index !== "number" || !Number.isInteger(index) || !batch[index]) {
          throw new Error(t("cache.server.invalidMissing"));
        }
        missing.push(batch[index]);
      }
    }
    return new Set(missing);
  }

  async function inspectAndUpdate(items: BookItem[], saved: Map<string, BookItem>, signal: AbortSignal) {
    // 容量淘汰可能移除刚刚核验过的文件，整轮必须使用同一个版本。
    const result = (await checkItems(items, signal)) ?? (await checkItems(items, signal));
    if (!result) {
      throw new Error(t("cache.server.changed"));
    }
    for (const item of items) {
      if (result.has(item)) {
        saved.delete(item.key);
      } else {
        saved.set(item.key, item);
      }
    }
    return result;
  }

  async function failedProgress(
    progress: BookProgress,
    remaining: Set<BookItem>,
    saved: Map<string, BookItem>,
    signal: AbortSignal,
  ) {
    const failed = new Set<number>();
    for (const item of remaining) {
      const href = item.check.resource.pageHref;
      const page = href && rules.address(href)?.page;
      if (page) {
        failed.add(page);
      }
      for (const index of item.indexes ?? []) {
        failed.add(index);
      }
    }
    const current = await query(progress, signal).catch(() => undefined);
    signal.throwIfAborted();
    const server = current ?? counts(saved.values(), "failed");
    server.phase = "failed";
    server.failedPages = [...failed];
    return server;
  }

  async function reconcile(
    progress: BookProgress,
    signal: AbortSignal,
    report: (server: ServerBookProgress) => void,
    { changes, selected }: SyncOptions = {},
  ) {
    const { href } = progress.gallery;
    // 首次进入、整本补齐和手动校验都核对完整清单。连续阅读只校验新增和替换的资源。
    const previous = changes && !coversBook(progress, progress, scope) ? confirmed.get(href) : undefined;
    const saved = new Map(previous);
    report(counts(saved.values(), "checking"));
    const resources = previous && changes ? changes : await inventory(db, loaders, href, scope, signal, selected);
    const items = await bookItems(db, rules, href, resources, scope, signal);
    const missing = await inspectAndUpdate(items, saved, signal);
    if (missing.size) {
      const uploading = counts(saved.values(), "uploading");
      let sent = 0;
      let failure: string | undefined;
      report({ ...uploading, upload: { sent, total: missing.size } });
      for (const item of missing) {
        signal.throwIfAborted();
        try {
          await upload(href, item, signal);
        } catch (error) {
          signal.throwIfAborted();
          if (changes) {
            throw error;
          }
          // 单个文件未收到回执时继续补传其余项，最后统一复核实际落盘结果。
          failure ??= error instanceof Error ? error.message : t("cache.server.fillFailed");
          continue;
        }
        signal.throwIfAborted();
        sent++;
        report({ ...uploading, upload: { sent, total: missing.size } });
      }
      report(counts(saved.values(), "verifying"));
      const remaining = await inspectAndUpdate(items, saved, signal);
      if (remaining.size) {
        report(await failedProgress(progress, remaining, saved, signal));
        throw new Error(
          t("cache.server.missingFiles", { count: remaining.size, reason: failure ?? t("cache.storage.checkSpace") }),
        );
      }
    }
    signal.throwIfAborted();
    await finish(progress, saved, report, signal, Boolean(selected));
  }

  async function finish(
    progress: BookProgress,
    saved: Map<string, BookItem>,
    report: (server: ServerBookProgress) => void,
    signal: AbortSignal,
    selected: boolean,
  ) {
    const remote = selected ? await query(progress, signal) : undefined;
    if (selected && !remote) {
      // 旧服务只支持逐文件校验，核对本机清单汇总数量，补传范围仍限用户指定页。
      const resources = await inventory(db, loaders, progress.gallery.href, scope, signal);
      const items = await bookItems(db, rules, progress.gallery.href, resources, scope, signal);
      await inspectAndUpdate(items, saved, signal);
    }
    const local = counts(saved.values(), "partial");
    if (coversBook(progress, local, scope)) {
      local.phase = "verified";
    } else if (!selected && progress.complete) {
      throw new Error(t("cache.inventory.recache"));
    }
    local.checkedAt = Date.now();
    const server = (selected ? remote : await query(progress, signal)) ?? local;
    signal.throwIfAborted();
    if (!selected && progress.complete && server.phase !== "verified") {
      report(server);
      throw new Error(t("cache.server.reverify"));
    }
    await db.confirm(progress, await connection, scope, server);
    signal.throwIfAborted();
    confirmed.delete(progress.gallery.href);
    if (!selected && local.phase === "partial") {
      confirmed.set(progress.gallery.href, saved);
      const oldest = confirmed.keys().next();
      if (confirmed.size > 12 && !oldest.done) {
        confirmed.delete(oldest.value);
      }
    }
    report(server);
  }
  return { scope, connection, inspect, reconcile, clear, forget: (href: string) => confirmed.delete(href) };
}
