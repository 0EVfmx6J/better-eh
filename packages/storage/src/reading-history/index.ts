import type { ReadingHistoryEntry, ReadingLibrary } from "@better-eh/core";
import type { createSyncClient } from "../client";
import { syncedReadingHistory } from "./sync";

/**
 * 读取本机选用的浏览历史。
 *
 * @param local 当前本地阅读库。
 * @param client 启用浏览历史同步时的连接。
 * @return 要展示的浏览历史。
 */
export function readReadingHistory(
  local: ReadingLibrary,
  client?: ReturnType<typeof createSyncClient>,
): ReadingHistoryEntry[] {
  return client ? syncedReadingHistory(client.records.history.values()) : local.history;
}
