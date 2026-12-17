import { computed, type Ref } from "vue";
import { t } from "../i18n";
import type { useNavigation } from "./useNavigation";
import type { useReader } from "./useReader";

/**
 * 提供当前页面的滚动内容、刷新条件和阅读菜单的键盘入口。
 *
 * @param options 当前页面、加载状态和阅读位置。
 * @param options1 用于处理正文点击和键盘操作的阅读器控制器。
 * @param desktopNavigation 是否采用桌面导航。
 * @param busy 当前是否正在加载内容。
 * @return 正文元素属性、条目标识和刷新限制。
 */
export function useAppScroll(
  { pending, savingTags, hasPrevious, loadingPrevious, page, activeReader: reader }: ReturnType<typeof useNavigation>,
  { readerFrames, tapReader, toggleReaderChrome }: ReturnType<typeof useReader>,
  desktopNavigation: Readonly<Ref<boolean>>,
  busy: Readonly<Ref<boolean>>,
) {
  const refreshBlocked = computed(
    () =>
      page.value.kind === "preferences" ||
      page.value.kind === "sync-settings" ||
      page.value.kind === "books" ||
      Boolean(pending.value || savingTags.value),
  );
  const pullRefreshBlocked = computed(() => refreshBlocked.value || hasPrevious.value || loadingPrevious.value);
  const virtual = computed(
    () =>
      page.value.kind !== "books" &&
      page.value.kind !== "tags" &&
      page.value.kind !== "preferences" &&
      page.value.kind !== "sync-settings" &&
      page.value.kind !== "rate-limited",
  );
  const scrollItemKeys = computed(() => {
    const current = page.value;
    if (current.kind === "catalog") {
      return current.items.map((item) => item.href);
    }
    if (current.kind === "gallery") {
      return current.thumbnails.map((item) => item.href);
    }
    if (current.kind === "reader") {
      return readerFrames.value.map((frame) => frame.href);
    }
    return undefined;
  });
  const contentAttrs = computed(() => ({
    class: { "shell main": true, "reader-main": Boolean(reader.value) },
    "aria-busy": busy.value,
    tabindex: reader.value && !desktopNavigation.value ? 0 : undefined,
    "aria-label": reader.value && !desktopNavigation.value ? t("reader.toolbar.hint") : undefined,
    onClick: tapReader,
    onKeydown: (event: KeyboardEvent) => {
      if (event.key === "Enter" && event.target === event.currentTarget && reader.value && !desktopNavigation.value) {
        toggleReaderChrome();
      }
    },
  }));
  return { refreshBlocked, pullRefreshBlocked, virtual, scrollItemKeys, contentAttrs };
}
