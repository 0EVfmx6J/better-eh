import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";
import type { SiteAdapter, TagDirectory } from "@better-eh/core";
import { locale } from "../i18n";

/**
 * 按当前站点加载词库，在界面间共享加载结果。
 *
 * @return 当前 Pinia 实例共享的标签词库和加载状态。
 */
export const useTagDirectoryStore = defineStore("tag-directory", () => {
  const directory = shallowRef<TagDirectory>();
  const fallback = shallowRef<TagDirectory>();
  const suggestionsDirectory = computed(() => directory.value ?? fallback.value);
  const loading = shallowRef(false);
  const failed = shallowRef(false);
  let pending: Promise<void> | undefined;

  async function load(adapter: Pick<SiteAdapter, "loadTagDirectory" | "starterTags">): Promise<void> {
    if (!adapter.loadTagDirectory || directory.value) {
      return;
    }
    if (pending) {
      return pending;
    }
    fallback.value = adapter.starterTags;
    loading.value = true;
    failed.value = false;
    pending = adapter
      .loadTagDirectory()
      .then((loaded) => {
        directory.value = loaded;
      })
      .catch(() => {
        failed.value = true;
      })
      .finally(() => {
        loading.value = false;
        pending = undefined;
      });
    return pending;
  }

  async function prepareCompletion(adapter: Pick<SiteAdapter, "loadTagDirectory" | "starterTags">): Promise<void> {
    await load(adapter);
    const current = directory.value;
    const prepared = await current?.prepareCompletion?.().catch(() => undefined);
    if (prepared && current === directory.value) {
      directory.value = prepared;
    }
  }

  const translate = computed(() => (locale.value === "zh-CN" ? directory.value?.translate : undefined));

  return { directory, suggestionsDirectory, loading, failed, load, prepareCompletion, translate };
});
