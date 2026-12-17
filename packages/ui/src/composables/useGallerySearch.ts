import { computed, nextTick, shallowRef, watch, type Ref } from "vue";
import { searchTokens, type SearchFilters, type GalleryTag, type SiteAdapter } from "@better-eh/core";
import type AppNavigation from "../components/AppNavigation.vue";
import { locale } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import { useSearchHistoryStore } from "../stores/search-history";
import { useSearchOptionsStore } from "../stores/search-options";
import { useTagDirectoryStore } from "../stores/tag-directory";
import { getFlightCenter } from "../utils/flight-geometry";
import { isPrimaryClick } from "../utils/is-primary-click";
import { mergeTerms, termKey } from "../utils/search-terms";
import { useIconFlight } from "./useIconFlight";
import type { useNavigation } from "./useNavigation";

/**
 * 详情页和搜索面板共用已添加的条件，当前列表的查询只在进入列表时用于初始化。
 */
function useSearchConditions(page: ReturnType<typeof useNavigation>["page"]) {
  const appliedQuery = computed(() => (page.value.kind === "catalog" ? page.value.query : ""));
  const search = shallowRef(appliedQuery.value);
  const conditions = computed({
    get: () => searchTokens(search.value).map(({ text }) => text),
    set: (terms: string[]) => {
      search.value = terms.join(" ");
    },
  });
  return { search, conditions, appliedQuery };
}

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
  header: Readonly<Ref<Pick<InstanceType<typeof AppNavigation>, "searchIcon" | "focusSearchToggle"> | null>>,
  compactSearch: Readonly<Ref<boolean>>,
  reducedMotion: Readonly<Ref<boolean>>,
  activate: (event: MouseEvent, url: string | undefined) => void,
) {
  const { currentUrl, page, navigate } = navigation;
  const searchOpen = shallowRef(false);
  const tagFlightElement = shallowRef<HTMLElement | null>(null);
  const tagFlight = useIconFlight(tagFlightElement, reducedMotion);

  const { search, conditions, appliedQuery } = useSearchConditions(page);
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
  const tagInSearch = computed(() => {
    const selected = tagSearch.value?.term;
    return selected && conditions.value.find((term) => termKey(term) === termKey(selected));
  });
  const preferences = usePreferencesStore();
  const settings = useSearchOptionsStore();
  const filters = adapter.searchFilters;
  const optional = Boolean(adapter.optionalTags);
  function initialFilters() {
    const explicit = filters?.(new URL(currentUrl.value));
    return explicit ?? (preferences.options.rememberFilters ? settings.filters : {});
  }
  const tags = useTagDirectoryStore();
  const { remember, refresh } = useSearchHistoryStore();

  function watchSearchContext() {
    watch(currentUrl, () => {
      tagFlight.cancel();
      searchOpen.value = false;
      tagSearch.value = undefined;
      if (page.value.kind === "catalog") {
        search.value = appliedQuery.value;
      }
    });

    watch(compactSearch, () => {
      tagFlight.cancel();
      searchOpen.value = false;
    });

    watch(
      [() => page.value.kind, locale],
      ([kind, language]) => {
        if (language === "zh-CN" && (kind === "gallery" || kind === "tags")) {
          void tags.load(adapter);
        }
      },
      { immediate: true },
    );
  }

  function loadTags(): Promise<void> {
    return tags.prepareCompletion(adapter);
  }

  function submitSearch(value = search.value, advanced?: SearchFilters) {
    searchOpen.value = false;
    const query = value.trim();
    search.value = query;
    remember(query);
    if (advanced && preferences.options.rememberFilters) {
      settings.filters = { ...advanced, date: undefined };
    }
    void navigate(adapter.search(new URL(currentUrl.value), query, advanced));
  }

  function openTagSearch(event: MouseEvent, tag: GalleryTag): void {
    if (tag.searchTerm && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && event.button === 0) {
      event.preventDefault();
      conditions.value = mergeTerms(conditions.value, "-" + tag.searchTerm);
      tagSearch.value = undefined;
      openSearch();
      return;
    }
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

  async function toggleTagInSearch(sign: string): Promise<void> {
    const selection = tagSearch.value;
    if (!selection) {
      return;
    }
    const { term, trigger } = selection;
    const existing = tagInSearch.value;
    const removing = sign === "remove";
    const start = removing ? undefined : getFlightCenter(trigger);
    dismissTagSearch(true);
    conditions.value = removing
      ? conditions.value.filter((item) => item !== existing)
      : mergeTerms(conditions.value, sign + term);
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
  function tagActions() {
    return {
      tagsHref: navigation.tagsHref,
      loadTagGroup: navigation.loadTagGroup,
      tagSearch,
      uploaderTag,
      tagFlightElement,
      tagInSearch,
      openTagSearch,
      dismissTagSearch,
      toggleTagInSearch,
      runTagSearch,
    };
  }
  return {
    search,
    conditions,
    appliedQuery,
    optional,
    filters,
    initialFilters,
    ...tagActions(),
    searchOpen,
    loadTags,
    submitSearch,
    openSearch,
    closeSearch,
  };
}
