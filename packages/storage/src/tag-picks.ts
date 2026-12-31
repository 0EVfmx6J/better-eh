import type { Storage } from "@better-eh/core";
import { mergeTagPicks, type TagPreferences } from "@better-eh/core/tag-picks";
import type { createSyncClient } from "./client";

const empty: TagPreferences = { clearedAt: 0, picks: [] };

/**
 * 只在打开页面、返回前台、确认选词和清除时同步。旧服务端继续使用本地记录。
 *
 * @param client 本站共用的增量同步连接。
 * @param browser 当前站点窗口。
 * @return 选词偏好的同步方法。
 */
export function createTagSync(
  client: ReturnType<typeof createSyncClient>,
  browser: Window,
): NonNullable<Storage["syncTagPicks"]> {
  return async (read, apply) => {
    async function reconcile() {
      await client.run();
      if (!client.supportsTagPicks) {
        return;
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        const record = client.records["tag-picks"].get("picks");
        const remote = record?.entry && "picks" in record.entry ? record.entry : empty;
        const merged = mergeTagPicks(read(), remote);
        apply(merged);
        if (JSON.stringify(merged) === JSON.stringify(remote)) {
          return;
        }
        const result = await client.write([
          { type: "put-tag-picks", baseRevision: record?.revision ?? 0, entry: merged },
        ]);
        if (result.refreshFailed || result.results[0] !== "conflict") {
          return;
        }
      }
    }
    await (browser.navigator.locks?.request("better-eh-picks", reconcile) ?? reconcile());
  };
}
