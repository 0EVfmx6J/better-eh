import { computed, nextTick, shallowRef, watch, type Ref } from "vue";
import { searchTokens, type GalleryTag, type SiteAdapter } from "@better-eh/core";
import type AppHeader from "../components/AppHeader.vue";
import { useSearchHistoryStore } from "../stores/search-history";
import { useTagDirectoryStore } from "../stores/tag-directory";
import { getFlightCenter } from "../utils/flight-geometry";
import { isPrimaryClick } from "../utils/is-primary-click";
import { useIconFlight } from "./useIconFlight";
import type { useNavigation } from "./useNavigation";

/**
 * 管理标签搜索面板、搜索历史和画廊标签的快捷搜索。
 *
 * @param adapter 当前站点使用的适配器。
 * @param navigation 当前应用的路由、画廊和阅读器状态。
 * @param header 可以恢复搜索入口焦点或定位动画终点的顶部导航。
 * @param compactSearch 当前搜索入口是否采用窄屏布局。
 * @param reducedMotion 系统是否要求减少动画。
 * @param activate 拦截普通点击并在应用内打开目标地址。
 * @return 搜索面板状态和处理标签、历史与提交操作的方法。
 */
export function useGallerySearch(
  adapter: SiteAdapter,
  navigation: ReturnType<typeof useNavigation>,
  header: Readonly<Ref<Pick<InstanceType<typeof AppHeader>, "searchIcon" | "focusSearchToggle"> | null>>,
  compactSearch: Readonly<Ref<boolean>>,
  reducedMotion: Readonly<Ref<boolean>>,
  activate: (event: MouseEvent, url: string | undefined) => void,
) {
  const { currentUrl, page, navigate } = navigation;
  const searchOpen = shallowRef(false);
  const tagFlightElement = shallowRef<HTMLElement | null>(null);
  const tagFlight = useIconFlight(tagFlightElement, reducedMotion);

  const search = shallowRef(page.value.kind === "catalog" ? page.value.query : "");
  const uploader = computed(() => (page.value.kind === "gallery" ? page.value.uploader : ""));
  const uploaderTag = computed(() =>
    uploader.value ? adapter.uploaderSearch?.(new URL(currentUrl.value), uploader.value) : undefined,
  );
  const tagSearch = shallowRef<{
    /**
     * 当前选中或正在编辑的站点标签。
     */
    tag: GalleryTag;
    /**
     * 触发当前操作的元素，关闭后可归还焦点。
     */
    trigger: HTMLElement;
    /**
     * 指向这条记录对应的站内地址。
     */
    href: string;
    /**
     * 把该标签放入搜索框时使用的完整表达式。
     */
    term: string;
  }>();
  const remainingTerms = computed(() => {
    const selected = tagSearch.value?.term.toLowerCase();
    if (!selected) {
      return undefined;
    }
    const terms = searchTokens(search.value);
    const remaining = terms.filter(({ text }) => text.toLowerCase() !== selected);
    if (remaining.length !== terms.length) {
      return remaining;
    }
  });
  const tagInSearch = computed(() => remainingTerms.value !== undefined);
  const tags = useTagDirectoryStore();
  const { remember, refresh } = useSearchHistoryStore();

  function watchSearchContext() {
    watch(currentUrl, () => {
      tagFlight.cancel();
      searchOpen.value = false;
      tagSearch.value = undefined;
      if (page.value.kind === "catalog") {
        search.value = page.value.query;
      }
    });

    watch(compactSearch, () => {
      tagFlight.cancel();
      searchOpen.value = false;
    });

    watch(
      () => page.value.kind,
      (kind) => {
        if (kind === "gallery" || kind === "tags") {
          void tags.load(adapter);
        }
      },
      { immediate: true },
    );
  }

  function loadTags(): Promise<void> {
    return tags.prepareCompletion(adapter);
  }

  function submitSearch(value = search.value) {
    searchOpen.value = false;
    const query = value.trim();
    search.value = query;
    remember(query);
    void navigate(adapter.search(new URL(currentUrl.value), query));
  }

  function openTagSearch(event: MouseEvent, tag: GalleryTag): void {
    if (!isPrimaryClick(event) || !tag.href) {
      return;
    }
    if (!tag.searchTerm || !(event.currentTarget instanceof HTMLElement)) {
      activate(event, tag.href);
      return;
    }
    event.preventDefault();
    const trigger = event.currentTarget;
    tagSearch.value =
      tagSearch.value?.trigger === trigger ? undefined : { tag, trigger, href: tag.href, term: tag.searchTerm };
  }

  function dismissTagSearch(restoreFocus: boolean): void {
    const trigger = tagSearch.value?.trigger;
    tagSearch.value = undefined;
    if (restoreFocus) {
      trigger?.focus({ preventScroll: true });
    }
  }

  async function toggleTagInSearch(): Promise<void> {
    const selection = tagSearch.value;
    if (!selection) {
      return;
    }
    const { term, trigger } = selection;
    const remaining = remainingTerms.value;
    const start = remaining ? undefined : getFlightCenter(trigger);
    dismissTagSearch(true);
    search.value = remaining
      ? remaining.map(({ text }) => text).join(" ")
      : [search.value.trimEnd(), term].filter(Boolean).join(" ");
    await nextTick();
    if (start) {
      tagFlight.fly(start, header.value?.searchIcon());
    }
  }

  function runTagSearch(event: MouseEvent): void {
    if (!isPrimaryClick(event)) {
      return;
    }
    const selection = tagSearch.value;
    dismissTagSearch(true);
    if (!selection) {
      return;
    }
    remember(selection.term);
    activate(event, selection.href);
  }

  function openSearch(): void {
    searchOpen.value = true;
    void refresh();
  }

  async function closeSearch(restoreFocus = true): Promise<void> {
    if (!searchOpen.value) {
      return;
    }
    searchOpen.value = false;
    await nextTick();
    if (restoreFocus) {
      header.value?.focusSearchToggle();
    }
  }

  watchSearchContext();
  return {
    search,
    searchOpen,
    tagSearch,
    uploaderTag,
    tagFlightElement,
    tagInSearch,
    loadTags,
    submitSearch,
    openTagSearch,
    dismissTagSearch,
    toggleTagInSearch,
    runTagSearch,
    openSearch,
    closeSearch,
  };
}
