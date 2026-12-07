import type { ReadingLibrary, ReadingProgress } from "@better-eh/core";
import type { createSyncClient } from "../client";
import { localProgress } from "./local";
import { syncedProgress } from "./sync";

/**
 * 读取本机选用的续读位置。
 *
 * @param local 当前本地阅读库。
 * @param client 启用进度同步时的连接。
 * @return 要展示的续读位置。
 */
export function readProgress(
  local: ReadingLibrary,
  client?: ReturnType<typeof createSyncClient>,
): Record<string, ReadingProgress> {
  return client ? syncedProgress(client.records.progress.values()) : localProgress(local);
}
