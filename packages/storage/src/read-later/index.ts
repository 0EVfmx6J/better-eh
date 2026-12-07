import type { ReadingLibrary, ReadLaterEntry } from "@better-eh/core";
import type { createSyncClient } from "../client";
import { syncedReadLater } from "./sync";

/**
 * 读取本机选用的稍后阅读记录。
 *
 * @param local 当前本地阅读库。
 * @param client 启用稍后阅读同步时的连接。
 * @return 要展示的稍后阅读记录。
 */
export function readLater(local: ReadingLibrary, client?: ReturnType<typeof createSyncClient>): ReadLaterEntry[] {
  return client ? syncedReadLater(client.records.later.values()) : local.later;
}
