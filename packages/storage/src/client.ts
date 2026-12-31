import type {
  SyncChange,
  SyncDevice,
  SyncMutation,
  SyncOutcome,
  SyncRecord,
  SyncResponse,
  SyncScope,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { createSyncTransport } from "./transport";

const requestLimit = 100;

type MutationResult = SyncOutcome | "unknown" | "unsent";

/**
 * 同一项显式操作重试时用来找回原始请求。
 *
 * @param change 要上传的变更。
 * @return 可复用的操作键。
 */
function retryKey(change: SyncMutation): string | undefined {
  if (change.type === "put-later") {
    return "later:" + change.entry.gallery.href;
  }
  if (change.type === "delete-later") {
    return "later:" + change.href;
  }
  if (change.type === "delete-history" || change.type === "delete-progress") {
    return change.type + ":" + change.href;
  }
}

/**
 * 让搜索历史和阅读库共用同一个远程连接及当前站点的游标。
 *
 * @param endpoint 同步接口的完整地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @param site 当前站点的域名。
 * @param scope 要同步的记录范围。
 * @param browser 当前浏览器窗口。
 * @return 共用的增量同步连接。
 */
export function createSyncClient(
  endpoint: string,
  pairingCode: string,
  site: string,
  scope: SyncScope,
  browser: Window,
) {
  const requestSync = createSyncTransport(endpoint, pairingCode, site, scope);
  const { userAgent, maxTouchPoints } = browser.navigator;
  // 桌面版 User-Agent 的 iPad 仍支持多点触控。
  const mobile =
    /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  const sourceDevice: SyncDevice = mobile ? "mobile" : "desktop";
  const records = {
    search: new Map<string, SyncRecord>(),
    "tag-picks": new Map<string, SyncRecord>(),
    "saved-searches": new Map<string, SyncRecord>(),
    history: new Map<string, SyncRecord>(),
    progress: new Map<string, SyncRecord>(),
    later: new Map<string, SyncRecord>(),
  };
  const listeners = new Set<(changes: SyncRecord[]) => void>();
  let supportsTagPicks = false;
  let supportsSavedSearches = false;
  let cursor = 0;
  let queue = Promise.resolve();
  let pendingRead: Promise<void> | undefined;
  const unconfirmed = new Map<string, SyncChange>();

  function applyRecords(updates: SyncRecord[]) {
    for (const record of updates.filter(({ collection }) => enabled[collection])) {
      const collection = records[record.collection];
      if (record.entry) {
        collection.set(record.key, record);
      } else if (record.collection === "search" && !record.key) {
        collection.clear();
      } else {
        collection.delete(record.key);
      }
    }
    listeners.forEach((listen) => listen(updates));
  }

  async function finishRead(response: SyncResponse, keepReceived = false): Promise<void> {
    supportsTagPicks = response.supportsTagPicks === true;
    supportsSavedSearches = response.supportsSavedSearches === true;
    const updates = [...response.records];
    try {
      while (response.hasMore) {
        response = await requestSync(response.cursor, []);
        updates.push(...response.records);
      }
    } catch (error) {
      if (keepReceived) {
        cursor = response.cursor;
        applyRecords(updates);
      }
      throw error;
    }
    cursor = response.cursor;
    applyRecords(updates);
  }

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function prepare(mutation: SyncMutation): SyncChange {
    const key = retryKey(mutation);
    const previous = key && unconfirmed.get(key);
    return previous && previous.type === mutation.type
      ? previous
      : { baseRevision: cursor, ...mutation, id: crypto.randomUUID() };
  }

  async function sendBatch(changes: SyncChange[]) {
    const response = await requestSync(cursor, changes).catch(() => undefined);
    const receipts = new Map(response?.outcomes.map(({ id, status }) => [id, status]));
    const results = changes.map((change) => {
      const status = receipts.get(change.id) ?? "unknown";
      const key = retryKey(change);
      if (key) {
        unconfirmed.delete(key);
        if (status === "unknown") {
          unconfirmed.set(key, change);
        }
      }
      return status;
    });
    const oldest = unconfirmed.keys();
    while (unconfirmed.size > 512) {
      const key = oldest.next();
      if (key.done) {
        break;
      }
      unconfirmed.delete(key.value);
    }
    return { response, results };
  }

  function write(mutations: SyncMutation[]) {
    return enqueue(async () => {
      const results: MutationResult[] = mutations.map(() => "unsent");
      let refreshFailed = false;
      for (let offset = 0; offset < mutations.length; offset += requestLimit) {
        const batch = mutations.slice(offset, offset + requestLimit).map(prepare);
        const { response, results: received } = await sendBatch(batch);
        results.splice(offset, batch.length, ...received);
        if (
          !response ||
          !(await finishRead(response, true).then(
            () => true,
            () => false,
          ))
        ) {
          refreshFailed = true;
          break;
        }
      }
      return { results, refreshFailed };
    });
  }

  async function run(mutations: SyncMutation[] = []): Promise<void> {
    if (mutations.length) {
      const { results, refreshFailed } = await write(mutations);
      if (results.includes("conflict")) {
        throw new Error(t("library.storage.changed"));
      }
      if (refreshFailed || results.some((status) => status !== "applied")) {
        throw new Error(t("sync.transport.incomplete"));
      }
      return;
    }
    pendingRead ??= enqueue(async () => finishRead(await requestSync(cursor, []))).finally(() => {
      pendingRead = undefined;
    });
    return pendingRead;
  }

  const enabled = {
    search: scope.searchHistory,
    "tag-picks": scope.tagPicks,
    "saved-searches": scope.savedSearches,
    history: scope.readingHistory,
    progress: scope.readingProgress,
    later: scope.readLater,
  };
  return {
    records,
    get supportsTagPicks() {
      return supportsTagPicks;
    },
    get supportsSavedSearches() {
      return supportsSavedSearches;
    },
    sourceDevice,
    run,
    write,
    subscribe(onChange: (changes: SyncRecord[]) => void) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    async checkConnection(): Promise<void> {
      await createSyncTransport(endpoint, pairingCode, site, {
        searchHistory: false,
        readingHistory: false,
        readingProgress: false,
        readLater: false,
      })(0, []);
    },
  };
}
