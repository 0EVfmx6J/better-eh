import { defineStore } from "pinia";
import { onScopeDispose, shallowRef } from "vue";
import type { SearchHistoryEntry, SearchHistoryRepository } from "@better-eh/core";
import { t } from "../i18n";

/**
 * 读取和保存近期搜索记录。
 *
 * @return 当前 Pinia 实例中的近期搜索记录及其维护方法。
 */
export const useSearchHistoryStore = defineStore("search-history", () => {
  const recent = shallowRef<SearchHistoryEntry[]>([]);
  const error = shallowRef("");
  const clearing = shallowRef(false);
  let repository: SearchHistoryRepository | undefined;
  let unsubscribe: (() => void) | undefined;
  function initialize(source: SearchHistoryRepository): void {
    unsubscribe?.();
    repository = source;
    unsubscribe = source.subscribe?.((entries) => {
      recent.value = entries;
    });
    void refresh();
  }

  async function update(read: () => Promise<SearchHistoryEntry[]>, failure: string): Promise<boolean> {
    error.value = "";
    try {
      recent.value = await read();
      return true;
    } catch {
      error.value = failure;
      return false;
    }
  }

  async function refresh(): Promise<void> {
    const source = repository;
    if (source) {
      await update(() => source.read(), t("search.history.readError"));
    }
  }

  function remember(query: string): void {
    const term = query.trim();
    if (!term) {
      return;
    }
    const source = repository;
    if (source) {
      const time = Date.now();
      void update(() => source.remember(term, time), t("search.history.saveError"));
    }
  }

  async function clear(): Promise<boolean> {
    const source = repository;
    if (!source || clearing.value) {
      return false;
    }
    clearing.value = true;
    try {
      return await update(() => source.clear(), t("search.history.clearError"));
    } finally {
      clearing.value = false;
    }
  }

  onScopeDispose(() => unsubscribe?.());

  return { recent, error, clearing, initialize, refresh, remember, clear };
});
