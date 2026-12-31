import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from "idb";
import type {
  BookCache,
  BookPageIndex,
  BookProgress,
  BookScope,
  CachedPage,
  ReadingGallery,
  ServerBookProgress,
  Thumbnail,
} from "@better-eh/core";
import { pageCacheNames, type CacheRules } from "@better-eh/core/cache";
import { t } from "@better-eh/core/messages";
import type { createImageCacheLoaders } from "../image-cache";
import type { BookAsset } from "../types/book-cache";
import { coversBook } from "./inventory";

interface BookRecord extends BookProgress {
  /**
   * 单独同步页面或图片时，另一类资源的并发写入不会使本轮校验失效。
   */
  changed?: Record<"pages" | "images", number>;
  /**
   * 仅展示同一个配对服务和缓存范围下的上次核对结果。
   */
  confirmation?: {
    /**
     * 服务地址、配对与同步范围的摘要。
     */
    connection: string;
    /**
     * 校验未启用的资源变化时保留上次结果。
     */
    scope: BookScope;
    /**
     * 保存时已经核对的进度。
     */
    server: ServerBookProgress;
  };
}

interface BookDatabase extends DBSchema {
  /**
   * 进度记录只包含轻量的画廊信息。
   */
  books: {
    /**
     * 画廊的规范地址。
     */
    key: string;
    /**
     * 上一次成功写入后的进度。
     */
    value: BookRecord;
  };
  /**
   * 分页快照和图片分开读取，打开详情时无需加载整本图片。
   */
  pages: {
    /**
     * 画廊地址和分页键。
     */
    key: [string, string];
    /**
     * 包含索引字段的页面快照。
     */
    value: CachedPage & Record<"key", string>;
    /**
     * 支持从阅读地址直接定位页面。
     */
    indexes: Record<"byPage", string>;
  };
  /**
   * 一个封面可以被多本画廊使用，每本独立持有、删除自己的副本。
   */
  images: {
    /**
     * 画廊地址和图片键。
     */
    key: [string, string];
    /**
     * 图片内容和索引字段。
     */
    value: StoredImage;
    /**
     * 支持独立读取封面、缩略图和正文图片。
     */
    indexes: Record<"byImage", string>;
  };
}

interface StoredImage {
  /**
   * 与内存缓存共用的图片键。
   */
  key: string;
  /**
   * 按字节保存，兼容无法直接写入 Blob 的 WebKit 存储环境。
   */
  bytes: ArrayBuffer;
  /**
   * 恢复图片时要用的媒体类型。
   */
  type: string;
}

type BookStores = ["books", "pages", "images"];
type Write = IDBPTransaction<BookDatabase, BookStores, "readwrite">;
type Read = IDBPTransaction<BookDatabase, BookStores, "readonly">;
type ReaderResource = ReturnType<typeof createImageCacheLoaders>["readerResource"];

async function storedKeys(tx: Read | Write, href: string) {
  const range = IDBKeyRange.bound([href], [href, []]);
  const [pages, images] = await Promise.all([
    tx.objectStore("pages").getAllKeys(range),
    tx.objectStore("images").getAllKeys(range),
  ]);
  return {
    pages: new Set(pages.map(([, key]) => key)),
    images: new Set(images.map(([, key]) => key)),
  };
}

function newBook({ href, title, cover, pages }: ReadingGallery): BookRecord {
  return {
    gallery: { href, title, cover, pages },
    details: 0,
    batches: 0,
    thumbnails: 0,
    readers: 0,
    images: 0,
    bytes: 0,
    complete: false,
    cover: false,
    manual: false,
    revision: 0,
  };
}

function restore(book: BookRecord) {
  // 旧版只有手动任务，首批详情及封面在同一个事务中写入。
  book.cover ??= Boolean(book.gallery.cover && book.details);
  book.manual ??= true;
  book.revision ??= 0;
  return book;
}

function progress(book: BookRecord): BookProgress {
  const { confirmation: _confirmation, changed: _changed, ...value } = restore(book);
  return value;
}

function updateDetail(book: BookRecord, entry: CachedPage, batch: number) {
  const { page } = entry;
  if (page.kind !== "gallery") {
    return;
  }
  const { gallery } = book;
  if (batch === 1 || !book.details) {
    gallery.title = page.title;
    gallery.pages = page.pages || gallery.pages;
    gallery.cover = page.cover ?? gallery.cover;
  }
  if (!page.next) {
    gallery.pages = page.thumbnails.at(-1)?.index ?? gallery.pages;
    book.batches = batch;
  } else if (batch === 1 || !book.batches) {
    book.batches = Math.max(batch + 1, Math.ceil(gallery.pages / page.thumbnails.length));
  }
}

async function commit(tx: Write, book: BookRecord, kind: "pages" | "images") {
  book.complete = coversBook(book, book, "all");
  if (book.complete) {
    delete book.unfinished;
    delete book.skipped;
  }
  book.changed ??= { pages: book.revision, images: book.revision };
  book.revision++;
  book.changed[kind] = book.revision;
  if (book.confirmation?.scope === "all" || book.confirmation?.scope === kind) {
    delete book.confirmation;
  }
  await tx.objectStore("books").put(book, book.gallery.href);
}

/**
 * 浏览与整本下载共用的持久化缓存。
 *
 * @param rules 当前站点使用的页面地址规则。
 * @return 整本缓存的事务和单资源查询方法。
 */
export function createBookDatabase(rules: CacheRules) {
  const listeners = new Set<Parameters<BookCache["onPageSaved"]>[0]>();
  let opening: Promise<IDBPDatabase<BookDatabase>> | undefined;
  function open() {
    opening ??= openDB<BookDatabase>("better-eh-books", 1, {
      upgrade(db) {
        db.createObjectStore("books");
        db.createObjectStore("pages").createIndex("byPage", "key");
        db.createObjectStore("images").createIndex("byImage", "key");
      },
      terminated() {
        opening = undefined;
      },
    }).catch((error) => {
      opening = undefined;
      throw error;
    });
    return opening;
  }

  function pageKey(href: string) {
    const address = rules.address(href);
    if (!address) {
      throw new Error(t("cache.storage.unknownPage"));
    }
    return pageCacheNames(address).name;
  }

  const onPageSaved: BookCache["onPageSaved"] = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  async function pageIndex(href: string, thumbnails: readonly Thumbnail[], readerResource: ReaderResource) {
    const tx = (await open()).transaction(["books", "pages", "images"]);
    const { pages, images } = await storedKeys(tx, href);
    const result: BookPageIndex = { readers: [], images: [] };
    for (const thumb of thumbnails) {
      if (pages.has(pageKey(thumb.href))) {
        result.readers.push(thumb.index);
      }
      if (images.has(readerResource(thumb.href).key)) {
        result.images.push(thumb.index);
      }
    }
    return result;
  }

  async function readPage(url: URL): Promise<CachedPage | undefined> {
    const key = pageKey(url.href);
    return (await open()).getFromIndex("pages", "byPage", key);
  }

  async function readImage(key: string) {
    const record = await (await open()).getFromIndex("images", "byImage", key);
    return record && new Blob([record.bytes], { type: record.type });
  }

  async function write<T>(run: (tx: Write) => Promise<T>) {
    const tx = (await open()).transaction(["books", "pages", "images"], "readwrite");
    try {
      const result = await run(tx);
      await tx.done;
      return result;
    } catch (error) {
      // put 在生成请求之前也可能同步失败，此时浏览器不会自动回滚前面的写入。
      if (!tx.error) {
        try {
          tx.abort();
        } catch {
          // 事务已经结束。
        }
      }
      await tx.done.catch(() => undefined);
      throw error;
    }
  }

  async function start(gallery: ReadingGallery, selected: boolean, rebuild = false) {
    return write(async (tx) => {
      const saved = await tx.objectStore("books").get(gallery.href);
      const book = saved && !rebuild ? restore(saved) : newBook(gallery);
      if (rebuild) {
        await clearResources(tx, gallery.href);
        // 保持版本单调递增，阻止清理前的服务器校验结果写回新记录。
        book.revision = (saved?.revision ?? 0) + 1;
      }
      const resuming = !selected && book.manual;
      // 单页补齐不改变上次整本任务的暂停状态。
      if (!selected) {
        book.manual = true;
        if (!book.complete) {
          book.unfinished = true;
        }
      }
      await tx.objectStore("books").put(book, gallery.href);
      return { progress: progress(book), resuming };
    });
  }

  async function savePage(gallery: ReadingGallery, entry: CachedPage, replace = false) {
    const { href } = gallery;
    const key = pageKey(entry.url);
    const batch = rules.address(entry.url)?.batch ?? 1;
    const value = await write(async (tx) => {
      const saved = await tx.objectStore("books").get(href);
      const book = saved ? restore(saved) : newBook(gallery);
      const pages = tx.objectStore("pages");
      const exists = await pages.getKey([href, key]);
      if (exists && !replace) {
        return progress(book);
      }
      if (entry.page.kind === "reader") {
        book.gallery.pages ||= entry.page.total;
        if (!exists) {
          book.readers++;
        }
      } else {
        updateDetail(book, entry, batch);
        if (!exists) {
          book.details++;
        }
      }
      await pages.put({ ...entry, key }, [href, key]);
      await commit(tx, book, "pages");
      return progress(book);
    });
    if (entry.page.kind === "reader") {
      for (const listener of listeners) {
        listener(href, "readers", entry.page.index);
      }
    }
    return value;
  }

  async function saveImage(href: string, asset: BookAsset, image: Blob, replace = false) {
    const { key, counter, count } = asset;
    const bytes = await image.arrayBuffer();
    const index = counter === "images" ? rules.address(asset.resource.pageHref ?? "")?.page : undefined;
    const value = await write(async (tx) => {
      const saved = await tx.objectStore("books").get(href);
      if (!saved) {
        return;
      }
      const book = restore(saved);
      const images = tx.objectStore("images");
      const exists = await images.getKey([href, key]);
      if (exists && !replace) {
        return progress(book);
      }
      if (exists) {
        const previous = await images.get([href, key]);
        book.bytes -= previous?.bytes.byteLength ?? 0;
      } else if (counter === "cover") {
        book.cover = true;
      } else {
        book[counter] += count;
      }
      if (book.skipped) {
        // 普通阅读也可能在本轮下载结束后补回缺失的资源。
        if (counter === "cover") {
          book.skipped.cover = false;
        } else if (counter === "images") {
          book.skipped.pages = book.skipped.pages.filter((page) => page !== index);
        } else {
          const saved = new Set(asset.indexes);
          book.skipped.thumbnails = book.skipped.thumbnails.filter((index) => !saved.has(index));
        }
      }
      book.bytes += bytes.byteLength;
      await images.put({ key, bytes, type: image.type }, [href, key]);
      await commit(tx, book, "images");
      return progress(book);
    });
    if (value && index) {
      for (const listener of listeners) {
        listener(href, "images", index);
      }
    }
    return value;
  }

  async function skip(href: string, kind: "pages" | "thumbnails", indexes: number[], imageKey?: string) {
    return write(async (tx) => {
      const books = tx.objectStore("books");
      const book = await books.get(href);
      if (!book) {
        throw new Error(t("cache.storage.removed"));
      }
      // 普通阅读可能已在下载失败时补齐这张图片。
      if (!imageKey || !(await tx.objectStore("images").getKey([href, imageKey]))) {
        book.skipped ??= { pages: [], thumbnails: [], cover: false };
        book.skipped[kind] = [...new Set([...book.skipped[kind], ...indexes])];
        await books.put(book, href);
      }
      return progress(book);
    });
  }

  async function latest(href: string) {
    const saved = await (await open()).get("books", href);
    if (!saved) {
      throw new Error(t("cache.storage.removed"));
    }
    return progress(saved);
  }

  async function inventory(href: string) {
    const range = IDBKeyRange.bound([href], [href, []]);
    const tx = (await open()).transaction(["pages", "images"]);
    const [pages, keys] = await Promise.all([
      tx.objectStore("pages").getAll(range),
      tx.objectStore("images").getAllKeys(range),
    ]);
    return { pages, images: new Set(keys.map(([, key]) => key)) };
  }

  async function confirm(value: BookProgress, connection: string, scope: BookScope, server: ServerBookProgress) {
    const { href } = value.gallery;
    await write(async (tx) => {
      const books = tx.objectStore("books");
      const book = await books.get(href);
      if (!book) {
        return;
      }
      const revision = scope === "all" ? book.revision : (book.changed?.[scope] ?? book.revision);
      if ((revision ?? 0) > value.revision || (book.revision ?? 0) < value.revision) {
        return;
      }
      book.confirmation = { connection, scope, server };
      await books.put(book, href);
    });
  }

  async function finish(
    href: string,
    thumbnails: Thumbnail[],
    thumbnailKeys: Map<number, string>,
    readerResource: ReaderResource,
  ) {
    return write(async (tx) => {
      const book = await tx.objectStore("books").get(href);
      if (!book) {
        throw new Error(t("cache.storage.removed"));
      }
      // 下载期间普通阅读也可能补回失败页，按实际落盘的键确定本轮缺口。
      const { pages, images } = await storedKeys(tx, href);
      const skipped: NonNullable<BookProgress["skipped"]> = {
        pages: [],
        thumbnails: [],
        cover: Boolean(book.gallery.cover && !book.cover),
      };
      for (const thumb of thumbnails) {
        if (!pages.has(pageKey(thumb.href)) || !images.has(readerResource(thumb.href).key)) {
          skipped.pages.push(thumb.index);
        }
        const key = thumbnailKeys.get(thumb.index);
        if (!key || !images.has(key)) {
          skipped.thumbnails.push(thumb.index);
        }
      }
      // 详情刷新后，同一张已保存的拼图可能覆盖了之前缺少图址的页码。
      book.thumbnails = thumbnails.length - skipped.thumbnails.length;
      delete book.unfinished;
      book.skipped = skipped;
      if (!skipped.pages.length && !skipped.thumbnails.length && !skipped.cover && !coversBook(book, book, "all")) {
        throw new Error(t("cache.inventory.missing"));
      }
      await commit(tx, book, "images");
      return progress(book);
    });
  }

  async function list(connection?: string) {
    const books = await (await open()).getAll("books");
    return books.map((book) => ({
      ...progress(book),
      lastCheck: connection && book.confirmation?.connection === connection ? book.confirmation.server : undefined,
    }));
  }

  async function clearResources(tx: Write, href: string) {
    const range = IDBKeyRange.bound([href], [href, []]);
    await tx.objectStore("images").delete(range);
    await tx.objectStore("pages").delete(range);
  }

  async function remove(href: string) {
    await write(async (tx) => {
      await clearResources(tx, href);
      await tx.objectStore("books").delete(href);
    });
  }

  return {
    list,
    onPageSaved,
    pageIndex,
    skip,
    finish,
    hasImage: async (href: string, key: string) => Boolean(await (await open()).getKey("images", [href, key])),
    getImage: async (href: string, key: string) => (await open()).get("images", [href, key]),
    getPage: async (href: string, url: string) => (await open()).get("pages", [href, pageKey(url)]),
    readPage,
    readImage,
    start,
    latest,
    savePage,
    saveImage,
    inventory,
    confirm,
    remove,
  };
}
