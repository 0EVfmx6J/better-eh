<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import type { CompleteTags, SiteNavigationItem } from "@better-eh/core";
import type { useAppRouting } from "../composables/useAppRouting";
import type { useGallerySearch } from "../composables/useGallerySearch";
import { isPrimaryClick } from "../utils/is-primary-click";
import AppHeader from "./AppHeader.vue";
import GallerySearchPanel from "./GallerySearchPanel.vue";
import SiteMenu from "./SiteMenu.vue";
import SiteNavLinks from "./SiteNavLinks.vue";

const props = defineProps<{
  /**
   * 站点链接以及返回和刷新动作。
   */
  routing: Pick<
    ReturnType<typeof useAppRouting>,
    "home" | "back" | "nativeHref" | "navigationItems" | "activeUrl" | "goBack" | "refreshPage"
  >;
  /**
   * 当前查询和搜索面板操作。
   */
  searchPanel: Pick<
    ReturnType<typeof useGallerySearch>,
    | "search"
    | "conditions"
    | "appliedQuery"
    | "searchOpen"
    | "openSearch"
    | "closeSearch"
    | "loadTags"
    | "submitSearch"
    | "filters"
    | "initialFilters"
    | "optional"
  >;
  /**
   * 当前站点可选的远程标签补全方法。
   */
  completeTags?: CompleteTags;
  /**
   * 阅读器收起工具栏时，同时隐藏顶部和侧边导航。
   */
  visible: boolean;
  /**
   * 当前窗口是否使用桌面导航。
   */
  desktop: boolean;
  /**
   * 当前是否进入阅读器。
   */
  isReader: boolean;
  /**
   * 阅读器标题，普通页面没有此项。
   */
  readerTitle?: string;
  /**
   * 是否有换页或连续加载正在进行。
   */
  busy: boolean;
  /**
   * 当前是否禁止刷新。
   */
  refreshBlocked: boolean;
  /**
   * 是否正在刷新当前页面或本地阅读库。
   */
  refreshing: boolean;
  /**
   * 是否正在打开原站。
   */
  openingNative?: boolean;
  /**
   * 当前页面是否有可加入稍后阅读的画廊。
   */
  canBookmark: boolean;
  /**
   * 当前画廊是否已加入稍后阅读。
   */
  savedForLater: boolean;
  /**
   * 阅读库忙时禁止重复操作。
   */
  bookmarksBusy: boolean;
}>();
const emit = defineEmits<{
  /**
   * 交给根组件处理普通站内点击。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 切换当前画廊的稍后阅读状态。
   */
  toggleBookmark: [event: MouseEvent];
}>();
const { search, conditions, appliedQuery, searchOpen, openSearch, closeSearch, loadTags, submitSearch } =
  props.searchPanel;
const { home, nativeHref, navigationItems, activeUrl, back, goBack, refreshPage } = props.routing;
const header = useTemplateRef("header");
const menuOpen = shallowRef(false);
const smallReaderHeader = useMediaQuery("(max-width: 480px)");
const wideReader = computed(() => props.desktop && props.isReader);
const compactSearch = computed(() => !props.desktop);

function closeSiteMenu(): void {
  menuOpen.value = false;
}

function selectSection(event: MouseEvent, item: SiteNavigationItem): void {
  if (!isPrimaryClick(event)) {
    return;
  }
  closeSiteMenu();
  if (!item.native) {
    emit("navigate", event, item.href);
  }
}

watch(
  () => props.isReader,
  (reading) => {
    if (reading) {
      closeSiteMenu();
    }
  },
  { immediate: true },
);
watch(
  () => props.desktop,
  (wide) => {
    if (wide) {
      closeSiteMenu();
    }
  },
);

// 搜索面板关闭和阅读器返回顶部时，需要将焦点交回实际的顶部控件。
defineExpose({
  searchIcon: () => header.value?.searchIcon(),
  focusSearchToggle: () => header.value?.focusSearchToggle(),
  focusNavigation: () => header.value?.focusNavigation(),
});
</script>

<template>
  <AppHeader
    v-show="visible"
    ref="header"
    :search="search"
    :search-open="searchOpen"
    :home="home"
    :back="back"
    :has-navigation="navigationItems.length > 0"
    :menu-open="menuOpen"
    :compact-search="compactSearch"
    :wide-reader="wideReader"
    :small-reader-header="smallReaderHeader"
    :is-reader="isReader"
    :reader-title="readerTitle"
    :busy="busy"
    :refresh-blocked="refreshBlocked"
    :refreshing-content="refreshing"
    :native-href="nativeHref"
    :opening-native="openingNative"
    :can-bookmark="canBookmark"
    :saved-for-later="savedForLater"
    :bookmarks-busy="bookmarksBusy"
    @navigate="(event, href) => emit('navigate', event, href)"
    @go-back="goBack"
    @open-site-menu="menuOpen = true"
    @open-search="openSearch()"
    @refresh="refreshPage"
    @toggle-bookmark="emit('toggleBookmark', $event)"
  >
    <GallerySearchPanel
      v-if="searchOpen"
      v-model:conditions="conditions"
      :has-applied-query="Boolean(appliedQuery)"
      :optional="searchPanel.optional"
      :filters="searchPanel.filters ? searchPanel.initialFilters() : undefined"
      :desktop="!compactSearch"
      :complete-tags="completeTags"
      @close="closeSearch"
      @load-tags="loadTags"
      @search="submitSearch"
    />
  </AppHeader>

  <aside v-if="navigationItems.length" v-show="visible" class="site-sidebar">
    <SiteNavLinks :items="navigationItems" :current-url="activeUrl" @select="selectSection" />
  </aside>

  <SiteMenu
    v-if="navigationItems.length"
    :open="menuOpen"
    :items="navigationItems"
    :current-url="activeUrl"
    @close="closeSiteMenu"
    @select="selectSection"
  />
</template>
