import { defineStore } from "pinia";
import { onScopeDispose, shallowRef } from "vue";
import type { SavedSearch, SavedSearchRepository } from "@better-eh/core";
import { t } from "../i18n";

/**
 * 管理常用搜索及同步状态，离线时也能继续编辑。
 *
 * @return 当前组合、刷新方法和本机保存操作。
 */
export const useSavedSearchesStore = defineStore("saved-searches", () => {
  const groups = shallowRef<SavedSearch[]>([]);
  const error = shallowRef("");
  const syncing = shallowRef(false);
  let repository: SavedSearchRepository;
  let changedWhileSyncing = false;
  let unsubscribe: (() => void) | undefined;
  function reload() {
    try {
      groups.value = repository.read();
    } catch {
      error.value = t("search.saved.readError");
    }
  }
  function initialize(source: SavedSearchRepository) {
    unsubscribe?.();
    repository = source;
    unsubscribe = source.subscribe(reload);
    reload();
    void refresh();
  }
  onScopeDispose(() => unsubscribe?.());
  async function refresh() {
    if (syncing.value) {
      return;
    }
    syncing.value = true;
    try {
      do {
        changedWhileSyncing = false;
        await repository.refresh?.();
      } while (changedWhileSyncing);
      error.value = "";
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : t("search.saved.syncError");
    } finally {
      reload();
      syncing.value = false;
    }
  }
  function save(next: SavedSearch[]) {
    try {
      repository.save(groups.value, next);
      groups.value = next;
      changedWhileSyncing = syncing.value;
      void refresh();
      return true;
    } catch (cause) {
      reload();
      error.value = cause instanceof Error ? cause.message : t("search.saved.writeError");
      return false;
    }
  }
  return { groups, error, syncing, initialize, refresh, save };
});
