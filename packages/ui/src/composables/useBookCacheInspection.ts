import { useEventListener, useIntersectionObserver } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, watch, type Ref } from "vue";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import type { BookTask } from "../stores/types/book-cache";

/**
 * 仅为可见的缓存面板刷新服务器清单，切换画廊或离开时中止旧请求。
 *
 * @param panel 用于判断面板可见性的容器。
 * @param task 当前画廊的缓存任务。
 * @return 手动刷新入口、请求状态及失败提示。
 */
export function useBookCacheInspection(
  panel: Readonly<Ref<HTMLElement | null>>,
  task: Readonly<Ref<BookTask | undefined>>,
) {
  const cache = useBookCacheStore();
  const visible = shallowRef(false);
  const pending = shallowRef(false);
  const refreshError = shallowRef("");
  let request: AbortController | undefined;
  const busy = computed(
    () =>
      task.value?.status === "saving" ||
      task.value?.status === "queued" ||
      ["checking", "uploading", "verifying"].includes(task.value?.server?.phase ?? ""),
  );

  async function refresh() {
    if (!cache.serverScope || !task.value?.progress || busy.value || pending.value) {
      return;
    }
    const controller = new AbortController();
    request = controller;
    pending.value = true;
    refreshError.value = "";
    try {
      await cache.inspect(task.value.gallery.href, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        refreshError.value = error instanceof Error ? error.message : t("cache.progress.serverError");
      }
    } finally {
      if (request === controller) {
        pending.value = false;
        request = undefined;
      }
    }
  }

  const { isSupported } = useIntersectionObserver(panel, ([entry]) => {
    visible.value = Boolean(entry?.isIntersecting);
  });
  watch(
    [() => task.value?.progress?.gallery.href, () => visible.value || !isSupported.value],
    ([href, shown]) => {
      request?.abort();
      request = undefined;
      pending.value = false;
      refreshError.value = "";
      if (href && shown) {
        void refresh();
      }
    },
    { immediate: true },
  );
  useEventListener(window, "focus", () => {
    if (visible.value || !isSupported.value) {
      void refresh();
    }
  });
  onScopeDispose(() => request?.abort());

  return { busy, pending, refreshError, refresh };
}
