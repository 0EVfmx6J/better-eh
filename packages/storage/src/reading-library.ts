import type {
  ReadingLibrary,
  ReadingLibraryChange,
  ReadingLibraryRepository,
  ReadingLibrarySection,
  ReadingLibraryWriteStatus,
  SyncMutation,
  SyncScope,
} from "@better-eh/core";
import type { createSyncClient } from "./client";
import { readLater } from "./read-later";
import { readReadingHistory } from "./reading-history";
import { createBrowserReadingLibrary } from "./reading-library-local";
import { readProgress } from "./reading-progress";

function mutationsFor(
  change: ReadingLibraryChange,
  time: number,
  scope: SyncScope,
  sourceDevice: "desktop" | "mobile",
): SyncMutation[] {
  if (change.type === "visit") {
    const { gallery, progress } = change;
    const changes: SyncMutation[] = [];
    if (scope.readingHistory) {
      changes.push({ type: "put-history", entry: { gallery, visitedAt: time, sourceDevice } });
    }
    if (scope.readingProgress && progress) {
      changes.push({ type: "put-progress", href: gallery.href, entry: { progress, progressAt: time } });
    }
    return changes;
  }
  if (change.type === "save-for-later" || change.type === "save-many-for-later") {
    const galleries = change.type === "save-for-later" ? [change.gallery] : [...change.galleries].reverse();
    return scope.readLater
      ? galleries.map((gallery) => ({ type: "put-later", entry: { gallery, savedAt: time, sourceDevice } }))
      : [];
  }
  const section =
    change.type === "remove-many" ? change.section : change.type === "remove-from-history" ? "history" : "later";
  const hrefs = change.type === "remove-many" ? change.hrefs : [change.href];
  if (section === "later") {
    return scope.readLater ? hrefs.map((href) => ({ type: "delete-later", href })) : [];
  }
  if (scope.readingHistory) {
    return hrefs.map((href) => ({ type: "delete-history", href, keepProgress: !scope.readingProgress }));
  }
  return scope.readingProgress ? hrefs.map((href) => ({ type: "delete-progress", href })) : [];
}

/**
 * 将同一画廊的本地和远端变更合并为界面可用的回执。
 *
 * @param items 已有的逐项结果。
 * @param changes 与回执顺序一致的请求。
 * @param statusAt 查询指定请求的回执。
 */
function recordResults(
  items: Map<string, ReadingLibraryWriteStatus>,
  changes: SyncMutation[],
  statusAt: (index: number) => ReadingLibraryWriteStatus,
): void {
  changes.forEach((change, index) => {
    const href =
      "href" in change ? change.href : "entry" in change && "gallery" in change.entry && change.entry.gallery.href;
    if (!href) {
      return;
    }
    const status = statusAt(index);
    if (!items.has(href) || status !== "applied") {
      items.set(href, status);
    }
  });
}

/**
 * 组装浏览历史、进度和稍后阅读，统一处理一次访问和删除。
 *
 * @param browser 当前浏览器窗口。
 * @param scope 本机同步的记录范围。
 * @param client 共用的同步连接。
 * @return 阅读库仓库。
 */
export function createReadingLibrary(
  browser: Window,
  scope: SyncScope,
  client?: ReturnType<typeof createSyncClient>,
): ReadingLibraryRepository {
  const localScope = {
    readingHistory: !scope.readingHistory,
    readingProgress: !scope.readingProgress,
    readLater: !scope.readLater,
  };
  const local = createBrowserReadingLibrary(browser, localScope);
  const remoteSections: ReadingLibrarySection[] = [];
  if (scope.readingHistory) {
    remoteSections.push("history");
  }
  if (scope.readingProgress) {
    remoteSections.push("progress");
  }
  if (scope.readLater) {
    remoteSections.push("later");
  }
  const syncLibrary = remoteSections.length ? client : undefined;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  async function snapshot() {
    const stored = remoteSections.length === 3 ? { history: [], later: [] } : await local.read().catch(() => undefined);
    const source: ReadingLibrary = stored ?? { history: [], later: [] };
    const progress = readProgress(source, scope.readingProgress ? client : undefined);
    const history = readReadingHistory(source, scope.readingHistory ? client : undefined).map((entry) => ({
      ...entry,
      progress: progress[entry.gallery.href],
    }));
    const library = { history, progress, later: readLater(source, scope.readLater ? client : undefined) };
    return { library, localUnavailable: !stored };
  }

  return {
    read: snapshot,
    remoteSections,
    refresh: syncLibrary && (() => syncLibrary.run()),
    async apply(change, time = Date.now()) {
      const items = new Map<string, ReadingLibraryWriteStatus>();
      const localChanges = mutationsFor(change, time, { ...localScope, searchHistory: false }, "desktop");
      if (localChanges.length) {
        const status = await local.apply(change, time).then(
          () => "applied" as const,
          () => "failed" as const,
        );
        recordResults(items, localChanges, () => status);
        notify();
      }
      const mutations = syncLibrary ? mutationsFor(change, time, scope, syncLibrary.sourceDevice) : [];
      if (!syncLibrary || !mutations.length) {
        return { items };
      }
      const { results, refreshFailed } = await syncLibrary.write(mutations);
      recordResults(items, mutations, (index) => results[index] ?? "unknown");
      return { items, refreshFailed };
    },
    subscribe(onChange) {
      listeners.add(onChange);
      const offLocal = local.subscribe(onChange);
      const offSync = syncLibrary?.subscribe((changes) => {
        if (
          changes.some(
            ({ collection }) =>
              collection !== "tag-picks" && collection !== "search" && collection !== "saved-searches",
          )
        ) {
          onChange();
        }
      });
      return () => {
        listeners.delete(onChange);
        offLocal();
        offSync?.();
      };
    },
  };
}
