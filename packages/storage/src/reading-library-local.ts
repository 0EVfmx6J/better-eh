import type {
  ReadingGallery,
  ReadingHistoryEntry,
  ReadingLibrary,
  ReadingLibraryChange,
  ReadingProgress,
  ReadLaterEntry,
  SyncScope,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { saveLocally } from "./read-later/local";
import { visitLocally } from "./reading-history/local";
import { localProgress, writeLocalProgress } from "./reading-progress/local";

const storageKey = "better-eh-reading-library-v1";
const all = { readingHistory: true, readingProgress: true, readLater: true };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUrl(value: unknown, origin?: string): value is string {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && (!origin || url.origin === origin);
  } catch {
    return false;
  }
}

function isDate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(new Date(value).getTime());
}

function isGallery(value: unknown, origin: string): value is ReadingGallery {
  return (
    isRecord(value) &&
    isUrl(value.href, origin) &&
    typeof value.title === "string" &&
    typeof value.pages === "number" &&
    Number.isSafeInteger(value.pages) &&
    value.pages >= 0 &&
    (value.cover === undefined || isUrl(value.cover))
  );
}

function isProgress(value: unknown, origin: string): value is ReadingProgress {
  return (
    isRecord(value) &&
    isUrl(value.href, origin) &&
    typeof value.index === "number" &&
    Number.isSafeInteger(value.index) &&
    value.index > 0
  );
}

type LocalScope = Pick<SyncScope, "readingHistory" | "readingProgress" | "readLater">;

function removeHistory(library: ReadingLibrary, hrefs: Set<string>, local: LocalScope): ReadingLibrary {
  if (!local.readingHistory && !local.readingProgress) {
    return library;
  }
  const history = local.readingHistory
    ? library.history.filter((entry) => !hrefs.has(entry.gallery.href))
    : library.history;
  const progress = local.readingProgress
    ? Object.fromEntries(Object.entries(library.progress ?? {}).filter(([href]) => !hrefs.has(href)))
    : library.progress;
  return { ...library, history, progress };
}

function applyChange(
  library: ReadingLibrary,
  change: ReadingLibraryChange,
  time: number,
  local: LocalScope,
): ReadingLibrary {
  switch (change.type) {
    case "visit": {
      if (!local.readingHistory && (!local.readingProgress || !change.progress)) {
        return library;
      }
      return {
        ...library,
        history: local.readingHistory ? visitLocally(library.history, change.gallery, time) : library.history,
        progress:
          local.readingProgress && change.progress
            ? writeLocalProgress(library, change.gallery.href, change.progress)
            : library.progress,
      };
    }
    case "save-for-later":
    case "save-many-for-later": {
      if (!local.readLater) {
        return library;
      }
      const galleries = change.type === "save-for-later" ? [change.gallery] : change.galleries;
      const later = saveLocally(library, galleries, time);
      return later === library.later ? library : { ...library, later };
    }
    case "remove-from-later":
    case "remove-from-history":
    case "remove-many": {
      const section =
        change.type === "remove-many" ? change.section : change.type === "remove-from-history" ? "history" : "later";
      const hrefs = new Set(change.type === "remove-many" ? change.hrefs : [change.href]);
      if (section === "later") {
        return local.readLater
          ? { ...library, later: library.later.filter((entry) => !hrefs.has(entry.gallery.href)) }
          : library;
      }
      return removeHistory(library, hrefs, local);
    }
  }
}

/**
 * 使用浏览器提供的存储实现阅读记录和稍后阅读。
 *
 * @param browser 提供存储、跨页通知和 IndexedDB 的窗口。
 * @param local 每项能力是否写入本机。
 * @return 在当前浏览器上下文中读写记录的接口。
 */
export function createBrowserReadingLibrary(browser: Window, local: LocalScope) {
  function read(scope: LocalScope): ReadingLibrary {
    const stored = browser.localStorage.getItem(storageKey);
    if (stored === null) {
      return { history: [], later: [] };
    }
    const value: unknown = JSON.parse(stored);
    if (!isRecord(value)) {
      throw new Error(t("library.storage.invalid"));
    }
    const readHistory = scope.readingHistory || (scope.readingProgress && !isRecord(value.progress));
    if ((readHistory && !Array.isArray(value.history)) || (scope.readLater && !Array.isArray(value.later))) {
      throw new Error(t("library.storage.invalid"));
    }
    // 逐条验证旧记录，损坏的单条记录不妨碍读取其余内容。正文链接须属于当前站点。
    const origin = browser.location.origin;
    const history = (readHistory ? (value.history as unknown[]) : []).filter(
      (entry): entry is ReadingHistoryEntry =>
        isRecord(entry) &&
        isGallery(entry.gallery, origin) &&
        isDate(entry.visitedAt) &&
        (entry.progress === undefined || isProgress(entry.progress, origin)),
    );
    const later = (scope.readLater ? (value.later as unknown[]) : []).filter(
      (entry): entry is ReadLaterEntry => isRecord(entry) && isGallery(entry.gallery, origin) && isDate(entry.savedAt),
    );
    const progress =
      scope.readingProgress && isRecord(value.progress)
        ? Object.fromEntries(
            Object.entries(value.progress).filter(
              (entry): entry is [string, ReadingProgress] => isUrl(entry[0], origin) && isProgress(entry[1], origin),
            ),
          )
        : undefined;
    // 已有本地记录的进度在第一次读写时并入独立字段。
    return {
      history: scope.readingHistory ? history.map((entry) => ({ ...entry, progress: undefined })) : [],
      later,
      progress: scope.readingProgress ? (progress ?? localProgress({ history, later })) : undefined,
    };
  }

  return {
    async read() {
      return read(local);
    },
    async apply(change: ReadingLibraryChange, time = Date.now()) {
      function mutate(): ReadingLibrary {
        const library = read(all);
        const updated = applyChange(library, change, time, local);
        if (updated !== library) {
          browser.localStorage.setItem(storageKey, JSON.stringify(updated));
        }
        return updated;
      }
      // 锁住整次读取、合并和写入，避免两个标签页用旧数据互相覆盖。
      return browser.navigator.locks ? browser.navigator.locks.request(storageKey, mutate) : mutate();
    },
    subscribe(onChange: () => void) {
      const listener = (event: StorageEvent) => {
        if (event.key === storageKey || event.key === null) {
          onChange();
        }
      };
      browser.addEventListener("storage", listener);
      return () => browser.removeEventListener("storage", listener);
    },
  };
}
