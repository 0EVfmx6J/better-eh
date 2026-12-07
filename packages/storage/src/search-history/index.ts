import type { SearchHistoryRepository } from "@better-eh/core";
import type { createSyncClient } from "../client";
import { createBrowserSearchHistory } from "./local";
import { createSyncedSearchHistory } from "./sync";

/**
 * 选择本地或同步搜索历史。
 *
 * @param browser 当前浏览器窗口。
 * @param client 启用搜索同步时使用的连接。
 * @return 搜索历史仓库。
 */
export function createSearchHistory(
  browser: Window,
  client?: ReturnType<typeof createSyncClient>,
): SearchHistoryRepository {
  return client ? createSyncedSearchHistory(client) : createBrowserSearchHistory(browser);
}
