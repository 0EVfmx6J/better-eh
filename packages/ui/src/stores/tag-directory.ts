import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";
import type { SiteAdapter, TagDirectory } from "@better-eh/core";

/**
 * 按当前站点加载词库，在界面间共享加载结果。
 *
 * @return 当前 Pinia 实例共享的标签词库和加载状态。
 */
export const useTagDirectoryStore = defineStore("tag-directory", () => {
  const directory = shallowRef<TagDirectory>();
  const loading = shallowRef(false);
  const failed = shallowRef(false);

  async function load(adapter: Pick<SiteAdapter, "loadTagDirectory">): Promise<void> {
    if (!adapter.loadTagDirectory || directory.value || loading.value) {
      return;
    }
    loading.value = true;
    failed.value = false;
    try {
      directory.value = await adapter.loadTagDirectory();
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }

  const translate = computed(() => directory.value?.translate);

  return { directory, loading, failed, load, translate };
});
