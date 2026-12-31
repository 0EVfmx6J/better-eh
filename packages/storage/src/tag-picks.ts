import type { Storage } from "@better-eh/core";
import { cacheDigest } from "@better-eh/core/cache";
import { mergeTagPicks, type TagPreferences } from "@better-eh/core/tag-picks";
import type { createSyncClient } from "./client";

const empty: TagPreferences = { clearedAt: 0, picks: [] };

/**
 * 只在打开页面、返回前台、确认选词和清除时同步。旧服务端继续使用本地记录。
 *
 * @param client 本站共用的增量同步连接。
 * @param browser 当前站点窗口。
 * @param endpoint 配对服务地址。
 * @param pairingCode 用于区分配对服务的连接信息。
 * @return 选词偏好的同步方法。
 */
export function createTagSync(
  client: ReturnType<typeof createSyncClient>,
  browser: Window,
  endpoint: string,
  pairingCode: string,
): NonNullable<Storage["syncTagPicks"]> {
  const identifier = cacheDigest(new TextEncoder().encode(JSON.stringify([endpoint, pairingCode])));
  return async (read, apply) => {
    async function reconcile() {
      await client.run();
      if (!client.supportsTagPicks) {
        return;
      }
      const key = "better-eh-picks:" + (await identifier);
      for (let attempt = 0; attempt < 4; attempt++) {
        const record = client.records["tag-picks"].get("picks");
        const remote = record?.entry && "picks" in record.entry ? record.entry : empty;
        // 覆盖导入后只重放设备上尚未同步的变化，避免旧快照回灌。
        const local = read();
        const baseline = browser.localStorage.getItem(key);
        const merged =
          record && baseline === JSON.stringify(local) ? mergeTagPicks(empty, remote) : mergeTagPicks(local, remote);
        apply(merged);
        if (JSON.stringify(merged) === JSON.stringify(remote)) {
          browser.localStorage.setItem(key, JSON.stringify(merged));
          return;
        }
        const result = await client.write([
          { type: "put-tag-picks", baseRevision: record?.revision ?? 0, entry: merged },
        ]);
        if (result.results[0] === "applied") {
          browser.localStorage.setItem(key, JSON.stringify(merged));
        }
        if (result.refreshFailed || result.results[0] !== "conflict") {
          return;
        }
      }
    }
    await (browser.navigator.locks?.request("better-eh-picks", reconcile) ?? reconcile());
  };
}
