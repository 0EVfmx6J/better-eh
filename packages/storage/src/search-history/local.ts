import type { SearchHistoryEntry, SearchHistoryRepository } from "@better-eh/core";
import { partitionRecent } from "@better-eh/core/history";

const storageKey = "better-eh-search-history";

function parseTerms(stored: string | null): string[] {
  let value: unknown;
  try {
    value = stored === null ? [] : JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  const terms = value.flatMap((item) => (typeof item === "string" && item.trim() ? [item.trim()] : []));
  return partitionRecent("search", [...new Set(terms)]).retained;
}

/**
 * 在浏览器中读取和维护本地搜索历史。
 *
 * @param browser 提供本地存储和跨标签页通知的窗口。
 * @return 界面用于读取、保存和清空搜索历史的接口。
 */
export function createBrowserSearchHistory(browser: Window): SearchHistoryRepository {
  function readTerms(): string[] {
    return parseTerms(browser.localStorage.getItem(storageKey));
  }

  function update(build: () => string[]): Promise<SearchHistoryEntry[]> {
    function write() {
      const terms = build();
      browser.localStorage.setItem(storageKey, JSON.stringify(terms));
      return terms.map((term) => ({ term }));
    }

    // 同源标签页把读取和写入放在同一把锁中。
    return browser.navigator.locks ? browser.navigator.locks.request(storageKey, write) : Promise.resolve(write());
  }

  return {
    async read() {
      return readTerms().map((term) => ({ term }));
    },
    async remember(query) {
      const term = query.trim();
      if (!term) {
        return readTerms().map((item) => ({ term: item }));
      }
      return update(() => partitionRecent("search", [term, ...readTerms().filter((item) => item !== term)]).retained);
    },
    async clear() {
      return update(() => []);
    },
    subscribe(onChange) {
      const listener = (event: StorageEvent) => {
        if (event.storageArea === browser.localStorage && (event.key === storageKey || event.key === null)) {
          onChange(readTerms().map((term) => ({ term })));
        }
      };
      browser.addEventListener("storage", listener);
      return () => browser.removeEventListener("storage", listener);
    },
  };
}
