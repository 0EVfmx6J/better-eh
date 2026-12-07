import type { SyncDevice, SyncMutation, SyncRecord, SyncScope } from "@better-eh/core";
import { createSyncTransport } from "./transport";

const requestLimit = 100;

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
    history: new Map<string, SyncRecord>(),
    progress: new Map<string, SyncRecord>(),
    later: new Map<string, SyncRecord>(),
  };
  const listeners = new Set<(changes: SyncRecord[]) => void>();
  let cursor = 0;
  let queue = Promise.resolve();
  let pendingRead: Promise<void> | undefined;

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

  async function exchange(mutations: SyncMutation[]) {
    const changes = mutations.map((mutation) => ({ ...mutation, id: crypto.randomUUID(), baseRevision: cursor }));
    let response = await requestSync(cursor, changes);
    const conflict = response.outcomes.some(({ status }) => status === "conflict");
    const updates = [...response.records];
    while (response.hasMore) {
      response = await requestSync(response.cursor, []);
      updates.push(...response.records);
    }
    cursor = response.cursor;
    applyRecords(updates);
    if (conflict) {
      throw new Error("记录已在其他设备修改，请重新操作。");
    }
  }

  function run(mutations: SyncMutation[] = []): Promise<void> {
    if (!mutations.length && pendingRead) {
      return pendingRead;
    }
    const result = queue.then(async () => {
      if (!mutations.length) {
        await exchange([]);
        return;
      }
      for (let offset = 0; offset < mutations.length; offset += requestLimit) {
        await exchange(mutations.slice(offset, offset + requestLimit));
      }
    });
    queue = result.catch(() => undefined);
    if (!mutations.length) {
      pendingRead = result.finally(() => {
        pendingRead = undefined;
      });
      return pendingRead;
    }
    return result;
  }

  const enabled = {
    search: scope.searchHistory,
    history: scope.readingHistory,
    progress: scope.readingProgress,
    later: scope.readLater,
  };
  return {
    records,
    sourceDevice,
    run,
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
