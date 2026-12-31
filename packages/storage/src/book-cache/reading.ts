import type {
  BookCache,
  BookProgress,
  GalleryImageLoader,
  PageEntry,
  ReaderImageLoader,
  ServerBookProgress,
  SiteAdapter,
} from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { t } from "@better-eh/core/messages";
import type { createImageCacheLoaders } from "../image-cache";
import { pageSnapshot } from "../page-cache";
import type { BookAsset, BookResource } from "../types/book-cache";
import type { createBookDatabase } from "./database";
import { bookAssets, validBookPage } from "./inventory";
import type { createBookSync } from "./sync";

type Listener = Parameters<BookCache["subscribe"]>[0];
type Images = ReturnType<typeof createImageCacheLoaders>;
type ImageResult = Awaited<ReturnType<ReaderImageLoader>>;

interface ReadingBook {
  /**
   * 当前画廊的规范地址。
   */
  href: string;
  /**
   * 同一本书的事务按加载顺序提交，图片必须晚于所属页面。
   */
  writes: Promise<void>;
  /**
   * 最近一次本机提交。
   */
  progress?: BookProgress;
  /**
   * 同一个详情批次的多个组件共用拼图清单。
   */
  assets: Map<string, Map<string, BookAsset>>;
  /**
   * 等待合并校验的资源。
   */
  changes: Map<string, BookResource>;
  /**
   * 等待短时间内到达的图片加载回调。
   */
  timer?: number;
  /**
   * 整本缓存或删除时停止本书的后台校验。
   */
  paused: boolean;
  /**
   * 正在进行的校验请求。
   */
  request?: AbortController;
  /**
   * 最近一次服务器报告。
   */
  server?: ServerBookProgress;
}

/**
 * 记录普通阅读实际取得的快照和显示成功的图片，合并同一本书的增量校验。
 *
 * @param db 整本任务共用的持久化存储。
 * @param images 按站点规则加载图片的方法。
 * @param rules 站点资源归属规则。
 * @param sync 当前连接启用的服务器校验。
 * @return 导航与图片加载钩子、进度订阅和任务协调方法。
 */
export function createReadingCache(
  db: ReturnType<typeof createBookDatabase>,
  images: Images,
  rules: CacheRules,
  sync?: ReturnType<typeof createBookSync>,
) {
  const books = new Map<string, ReadingBook>();
  const rebuilding = new Set<string>();
  const listeners = new Set<Listener>();

  function getBook(id: string, href: string) {
    let book = books.get(id);
    if (!book || book.href !== href) {
      book = { href, writes: Promise.resolve(), changes: new Map(), assets: new Map(), paused: false };
    }
    books.delete(id);
    books.set(id, book);
    if (books.size > 12) {
      for (const [key, value] of books) {
        if (!value.paused && !value.request && !value.timer && key !== id) {
          books.delete(key);
          break;
        }
      }
    }
    return book;
  }

  function subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function notify(book: ReadingBook, error?: string) {
    const { progress, server } = book;
    if (progress && !book.paused) {
      for (const listener of listeners) {
        listener(progress, server, error);
      }
    }
  }

  function schedule(book: ReadingBook) {
    if (!sync || book.paused || book.request || book.timer || !book.changes.size) {
      return;
    }
    book.timer = window.setTimeout(() => {
      book.timer = undefined;
      void verify(book);
    }, 450);
  }

  async function verify(book: ReadingBook) {
    const { progress, changes } = book;
    if (!sync || !progress || book.paused) {
      return;
    }
    const request = new AbortController();
    book.request = request;
    book.changes = new Map();
    try {
      await sync.reconcile(
        progress,
        request.signal,
        (server) => {
          if (!request.signal.aborted) {
            book.server =
              server.phase === "checking" && book.server?.checkedAt ? { ...book.server, phase: "checking" } : server;
            notify(book);
          }
        },
        { changes: changes.values() },
      );
    } catch (error) {
      if (!request.signal.aborted) {
        sync.forget(book.href);
        if (book.server) {
          book.server = { ...book.server, phase: "failed" };
        }
        notify(book, error instanceof Error ? error.message : t("cache.server.verifyError"));
      }
    } finally {
      book.request = undefined;
      schedule(book);
    }
  }

  function record(book: ReadingBook, progress: BookProgress, resource: BookResource) {
    const previous = book.progress;
    const same = previous?.revision === progress.revision;
    if (same && book.server?.phase !== "failed") {
      return;
    }
    book.progress = progress;
    const page = "page" in resource;
    const enabled = page ? sync?.scope !== "images" : sync?.scope !== "pages";
    if (enabled && book.server?.phase === "verified") {
      book.server = undefined;
    }
    notify(book);
    if (!sync) {
      return;
    }
    // 切换设备开关或其他标签页补写后，下一轮从数据库恢复已保存的资源清单。
    const gap = previous && !same && previous.revision + 1 !== progress.revision;
    const restoredImages = !previous && sync.scope === "images" && progress.bytes > 0;
    if (gap || restoredImages) {
      sync.forget(book.href);
    } else if (!enabled) {
      return;
    }
    book.changes.set(page ? resource.url : resource.key, resource);
    schedule(book);
  }

  function enqueue(book: ReadingBook, write: () => Promise<void>) {
    book.writes = book.writes.then(write).catch((error: unknown) => {
      notify(
        book,
        error instanceof DOMException && error.name === "QuotaExceededError"
          ? t("cache.storage.quota")
          : t("cache.storage.write"),
      );
    });
  }

  function observe(entry: PageEntry, adapter: SiteAdapter, refresh = false) {
    const snapshot = pageSnapshot(entry);
    if (!snapshot) {
      return;
    }
    const { page, url } = snapshot;
    const id = rules.address(url)?.galleryId;
    if (!id || rebuilding.has(id)) {
      return;
    }
    const source = page.kind === "gallery" ? page.href : (page.gallery ?? books.get(id)?.href);
    const href = source && (adapter.canonicalGalleryUrl?.(new URL(source)) ?? source);
    if (!href || !validBookPage(snapshot, href, rules)) {
      return;
    }
    const gallery =
      page.kind === "gallery"
        ? { href, title: page.title, pages: page.pages, cover: page.cover }
        : { href, title: page.title, pages: page.total };
    const current = getBook(id, href);
    enqueue(current, async () => {
      const progress = await db.savePage(gallery, snapshot, refresh);
      if (refresh) {
        current.assets.delete(url);
      }
      record(current, progress, snapshot);
    });
  }

  function track(book: ReadingBook, url: string, result: NonNullable<ImageResult>, replace: boolean) {
    enqueue(book, async () => {
      if (!replace && book.progress && (await db.hasImage(book.href, result.key)) && book.server?.phase !== "failed") {
        return;
      }
      let assets = book.assets.get(url);
      if (!assets) {
        const entry = await db.getPage(book.href, url);
        if (!entry) {
          return;
        }
        assets = await bookAssets(entry, images);
        if (entry.page.kind === "gallery") {
          book.assets.set(url, assets);
        }
      }
      const asset = assets.get(result.key);
      if (asset) {
        const progress = await db.saveImage(book.href, asset, result.image, replace);
        if (progress) {
          record(book, progress, asset);
        }
      }
    });
  }

  async function display(url: string | undefined, result: Promise<ImageResult>, signal: AbortSignal, replace = false) {
    const id = url && rules.address(url)?.galleryId;
    const book = id && books.get(id);
    const loaded = await result;
    if (!book || !loaded || !url) {
      return loaded;
    }
    return {
      ...loaded,
      cache() {
        if (!signal.aborted && books.get(id) === book && !rebuilding.has(id)) {
          loaded.cache?.();
          track(book, url, loaded, replace);
        }
      },
    };
  }

  const loadReaderImage: ReaderImageLoader = (frame, signal, onOrigin, priority) =>
    display(frame.href, images.loadReaderImage(frame, signal, onOrigin, priority), signal, frame.recovering);
  const loadGalleryImage: GalleryImageLoader = (url, signal, page, cover) =>
    display(page ?? cover, images.loadGalleryImage(url, signal, page), signal);

  function readerFailed(href: string) {
    const address = rules.address(href);
    const book = address && books.get(address.galleryId);
    const index = address?.page;
    if (!book || !index || rebuilding.has(address.galleryId)) {
      return;
    }
    enqueue(book, async () => {
      if (book.progress && !book.paused) {
        book.progress = await db.skip(book.href, "pages", [index], images.readerResource(href).key);
        notify(book);
      }
    });
  }

  async function pause(href: string, rebuild = false) {
    const id = rules.address(href)?.galleryId ?? "";
    const book = getBook(id, href);
    if (rebuild) {
      rebuilding.add(id);
    }
    book.paused = true;
    window.clearTimeout(book.timer);
    book.timer = undefined;
    book.request?.abort();
    await book.writes;
  }

  function resume(href: string, progress: BookProgress | undefined, fullCheckStarted: boolean) {
    const id = rules.address(href)?.galleryId ?? "";
    if (rebuilding.delete(id) && progress) {
      // 旧页面上还在解码的图片不能写入重新建立的记录。
      books.delete(id);
      getBook(id, href).progress = progress;
      return;
    }
    const book = books.get(id);
    if (book) {
      book.paused = false;
      if (progress && (!book.progress || book.progress.revision <= progress.revision)) {
        book.server = undefined;
        book.progress = progress;
        // 整本任务已接管这个版本的校验，失败或暂停后也不在后台重复补传。
        if (fullCheckStarted) {
          book.changes.clear();
          return;
        }
      }
      sync?.forget(href);
      schedule(book);
    }
  }

  async function clear(href: string) {
    const id = rules.address(href)?.galleryId ?? "";
    const pending = pause(href);
    books.delete(id);
    sync?.forget(href);
    await pending;
  }

  return { observe, loadReaderImage, loadGalleryImage, readerFailed, subscribe, pause, resume, clear };
}
