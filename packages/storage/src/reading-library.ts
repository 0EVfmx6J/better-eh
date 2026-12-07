import type {
  ReadingLibrary,
  ReadingLibraryChange,
  ReadingLibraryRepository,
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
  const local = createBrowserReadingLibrary(browser, {
    readingHistory: !scope.readingHistory,
    readingProgress: !scope.readingProgress,
    readLater: !scope.readLater,
  });
  const syncLibrary = scope.readingHistory || scope.readingProgress || scope.readLater ? client : undefined;

  async function snapshot(): Promise<ReadingLibrary> {
    const stored = await local.read();
    const progress = readProgress(stored, scope.readingProgress ? client : undefined);
    const history = readReadingHistory(stored, scope.readingHistory ? client : undefined).map((entry) => ({
      ...entry,
      progress: progress[entry.gallery.href],
    }));
    return { history, progress, later: readLater(stored, scope.readLater ? client : undefined) };
  }
  return {
    async read() {
      await syncLibrary?.run();
      return snapshot();
    },
    async apply(change, time = Date.now()) {
      const mutations = client ? mutationsFor(change, time, scope, client.sourceDevice) : [];
      await local.apply(change, time);
      if (mutations.length) {
        await syncLibrary?.run(mutations);
      }
      return snapshot();
    },
    subscribe(onChange) {
      const notify = () => {
        void snapshot()
          .then(onChange)
          .catch(() => undefined);
      };
      const offLocal = local.subscribe?.(notify);
      const offSync = syncLibrary?.subscribe((changes) => {
        if (changes.some(({ collection }) => collection !== "search")) {
          notify();
        }
      });
      return () => {
        offLocal?.();
        offSync?.();
      };
    },
  };
}
