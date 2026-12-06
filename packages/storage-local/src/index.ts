import type { StorageAdapter } from "@better-eh/core";
import { createBrowserReadingLibrary } from "./reading-library";
import { createBrowserSearchHistory } from "./search-history";

/**
 * 创建使用同一浏览器存储的本地适配器。
 *
 * @param browser 提供本地存储和跨标签页通知的窗口。
 * @return 当前浏览器的搜索历史和阅读库。
 */
export function createLocalStorageAdapter(browser: Window): StorageAdapter {
  return {
    searchHistory: createBrowserSearchHistory(browser),
    readingLibrary: createBrowserReadingLibrary(browser),
  };
}
