import { computed, ref, shallowRef, type Ref } from "vue";
import { firstReaderIndex, readerHasNext } from "../utils/reader-frames";
import type { createNavigationState } from "./createNavigationState";

/**
 * 判断哪一侧可以继续加载，以及是否已经抵达末页。
 *
 * @param options 供分页计算读取的导航和阅读器状态。
 * @param viewActive 可选的增强界面活动状态。
 * @return 两端的加载状态、失败提示和可继续加载的计算结果。
 */
export function createPaginationState(
  { route, reader }: ReturnType<typeof createNavigationState>,
  viewActive?: Readonly<Ref<boolean>>,
) {
  const loadingMore = ref(false);
  const loadMoreFailure = shallowRef<string>();
  const loadingPrevious = ref(false);
  const loadPreviousFailure = shallowRef<string>();
  const hasMore = computed(() => {
    const current = route.page.value;
    if (current.kind === "reader") {
      return readerHasNext(current) || Boolean(reader.nextChapter.value);
    }
    return "next" in current && Boolean(current.next);
  });
  const reachedEnd = computed(() => {
    if (
      viewActive?.value === false ||
      hasMore.value ||
      route.pending.value ||
      route.failure.value ||
      loadMoreFailure.value
    ) {
      return false;
    }
    if (loadingMore.value || loadingPrevious.value) {
      return false;
    }
    const current = route.page.value;
    if (current.kind === "catalog") {
      return Boolean(current.items.length || current.featured?.items.length);
    }
    if (current.kind === "gallery") {
      return current.thumbnails.length > 0;
    }
    return (
      current.kind === "reader" && (!current.total || (current.frames?.at(-1)?.index ?? current.index) >= current.total)
    );
  });
  const canLoadNextPage = computed(() => {
    const current = route.page.value;
    return current.kind === "reader" ? readerHasNext(current) : hasMore.value;
  });
  const canLoadNextChapter = computed(
    () =>
      Boolean(reader.nextChapter.value) &&
      !canLoadNextPage.value &&
      reader.readerChapter.value === reader.tailChapter.value,
  );
  const hasPrevious = computed(() => {
    const first = reader.firstSection.value;
    if (!first) {
      return false;
    }
    return Boolean(
      reader.previousChapter.value ||
      (firstReaderIndex(first.page) > 1 && (first.page.previous || (reader.readingQueue.value && first.page.gallery))),
    );
  });
  return {
    loadingMore,
    loadMoreFailure,
    loadingPrevious,
    loadPreviousFailure,
    hasMore,
    reachedEnd,
    canLoadNextPage,
    canLoadNextChapter,
    hasPrevious,
  };
}
