<script setup lang="ts">
import { usePreferredReducedMotion } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, onMounted, onUnmounted, provide, shallowRef, useTemplateRef, watch, type ShallowRef } from "vue";
import type { InitialPage, SiteAdapter, Storage } from "@better-eh/core";
import AppGalleryOverlays from "./components/AppGalleryOverlays.vue";
import AppNavigation from "./components/AppNavigation.vue";
import AppPageContent from "./components/AppPageContent.vue";
import AppReaderControls from "./components/AppReaderControls.vue";
import BackToTopButton from "./components/BackToTopButton.vue";
import Message from "./components/base/Message.vue";
import CatalogJumpButton from "./components/CatalogJumpButton.vue";
import InfiniteScroll from "./components/InfiniteScroll.vue";
import LoadingSpinner from "./components/LoadingSpinner.vue";
import NativeFrameNotice from "./components/NativeFrameNotice.vue";
import PageLinks from "./components/PageLinks.vue";
import type { FrameNotice } from "./components/types/native-frame";
import type { SyncSettingsControls } from "./components/types/sync-settings";
import { useAppRouting } from "./composables/useAppRouting";
import { useAppScroll } from "./composables/useAppScroll";
import { useGalleryLibrary } from "./composables/useGalleryLibrary";
import { useGallerySearch } from "./composables/useGallerySearch";
import { useNavigation } from "./composables/useNavigation";
import { useReader } from "./composables/useReader";
import { t, locale } from "./i18n";
import { useBookCacheStore } from "./stores/book-cache";
import { usePreferencesStore } from "./stores/preferences";
import { useReadingLibraryStore } from "./stores/reading-library";
import { useSavedSearchesStore } from "./stores/saved-searches";
import { useSearchHistoryStore } from "./stores/search-history";
import { useSearchOptionsStore } from "./stores/search-options";
import { galleryViewportKey } from "./utils/gallery-scroll";
import { galleryImageLoaderKey } from "./utils/galleryImageLoaderKey";
import { isPrimaryClick } from "./utils/is-primary-click";

const props = defineProps<{
  /**
   * 适配当前站点链接、页面和接口的对象。
   */
  adapter: SiteAdapter;
  /**
   * 挂载时已解析好的首屏数据或限流状态。
   */
  initialPage: InitialPage;
  /**
   * 挂载时与首屏模型对应的站点地址。
   */
  initialUrl: string;
  /**
   * 生成切到原站显示时要使用的地址。
   */
  nativeLink?: (href: string) => string;
  /**
   * 用户脚本的增强界面当前是否在前台。
   */
  viewActive?: ShallowRef<boolean>;
  /**
   * 是否正在等待原站页面载入。
   */
  openingNative?: ShallowRef<boolean>;
  /**
   * 嵌入原站失败后，供用户在新标签页打开的链接。
   */
  frameNotice?: ShallowRef<FrameNotice | undefined>;
  /**
   * 提供搜索历史和阅读库的存储适配器。
   */
  storage: Storage;
  /**
   * 当前设备提供的同步设置操作。
   */
  syncSettings?: SyncSettingsControls;
}>();
const scroll = useTemplateRef("scroll");
if (props.storage.loadGalleryImage) {
  provide(galleryImageLoaderKey, props.storage.loadGalleryImage);
}
const app = computed(() => scroll.value?.viewport ?? null);
const header = useTemplateRef("header");
const navigation = useNavigation(
  props.adapter,
  props.initialPage,
  props.initialUrl,
  app,
  computed(() => scroll.value?.content ?? null),
  props.viewActive,
  props.storage.createPageLoader,
);
const {
  page,
  navigate,
  pending,
  refreshing,
  returningToStart,
  seekingReader,
  activeReader: reader,
  loadingMore,
  loadMoreFailure,
  loadingPrevious,
  loadPreviousFailure,
  hasMore,
  reachedEnd,
  hasPrevious,
  loadMore,
  retryLoadMore,
} = navigation;
const { theme, desktopNavigation } = storeToRefs(usePreferencesStore());
useBookCacheStore().initialize(props.adapter, navigation.bookCache);
const readingLibrary = useReadingLibraryStore();
readingLibrary.initialize(props.storage.readingLibrary, navigation.loadGalleryCover);
const { bookmarksBusy } = storeToRefs(readingLibrary);
const { readLibrary } = readingLibrary;
useSearchHistoryStore().initialize(props.storage.searchHistory);
const searchOptions = useSearchOptionsStore();
searchOptions.initialize(props.storage.syncTagPicks);
const savedSearches = useSavedSearchesStore();
savedSearches.initialize(props.storage.savedSearches);
onMounted(() => document.addEventListener("visibilitychange", refreshLibraryWhenVisible));
onUnmounted(() => document.removeEventListener("visibilitychange", refreshLibraryWhenVisible));
watch(
  () => page.value.kind,
  (kind) => {
    if (kind === "library") {
      void readLibrary();
    }
  },
);
watch(() => props.viewActive?.value, refreshLibraryWhenVisible);
const motion = usePreferredReducedMotion();
const reducedMotion = computed(() => motion.value === "reduce");
const compactSearch = computed(() => !desktopNavigation.value);
const busy = computed(() => Boolean(pending.value || loadingMore.value || loadingPrevious.value));
const footerJump = computed(() => {
  const current = page.value;
  if (current.kind === "catalog") {
    return current.tailJump === undefined ? current.jump : current.tailJump;
  }
  return undefined;
});

const galleryLibrary = useGalleryLibrary({
  adapter: props.adapter,
  navigation,
  app,
  desktop: desktopNavigation,
  reducedMotion,
});
const { readingGallery, readerTotal, savedForLater, toggleReadLater } = galleryLibrary;
const gallerySearch = useGallerySearch(props.adapter, navigation, header, compactSearch, reducedMotion, activate);
const { searchOpen, closeSearch } = gallerySearch;
const readerUi = useReader({
  app,
  navigation,
  viewActive: props.viewActive,
  desktopNavigation,
  reducedMotion,
  focusNavigation: () => header.value?.focusNavigation(),
});
const {
  chromeVisible,
  paged,
  visibility,
  readerProgressDragging,
  readerPreloadDirection,
  canPreloadAtBottom,
  showBackToTop,
  returningToTop,
  backToTopTitle,
  backToTop,
} = readerUi;
/**
 * 翻页阅读通过预读方向补齐邻页，滚动列表的页尾提示只用于连续加载。
 */
const pagedReader = computed(() => Boolean(reader.value && paged.value));
watch([chromeVisible, () => props.viewActive?.value], ([visible, active]) => {
  if (!visible || active === false) {
    void closeSearch(false);
  }
});
provide(galleryViewportKey, { viewport: app, restoration: navigation.galleryRestoration, returningToTop });
const { refreshBlocked, pullRefreshBlocked, scrollItemKeys, contentAttrs } = useAppScroll(
  navigation,
  readerUi,
  desktopNavigation,
  busy,
);
const routing = useAppRouting(
  navigation,
  readerUi,
  galleryLibrary,
  props.adapter,
  () => props.nativeLink,
  readLibrary,
  activate,
  () => Boolean(props.syncSettings),
);
const { navigationItems, refreshFromTop } = routing;
const libraryRefreshing = computed(
  () => page.value.kind === "library" && readingLibrary.sectionBusy(page.value.section),
);

function refreshLibraryWhenVisible(): void {
  if (document.visibilityState === "visible" && props.viewActive?.value !== false) {
    void readLibrary();
    searchOptions.refresh();
    void savedSearches.refresh();
  }
}

function activate(event: MouseEvent, url: string | undefined) {
  if (!url || !isPrimaryClick(event)) {
    return;
  }
  event.preventDefault();
  void navigate(url, "push", undefined, undefined, event.currentTarget);
}
</script>

<template>
  <InfiniteScroll
    ref="scroll"
    class="eh-app"
    :class="{ 'has-site-nav': !reader && navigationItems.length, 'is-reader': reader }"
    :content-attrs="contentAttrs"
    :item-keys="scrollItemKeys"
    content-as="main"
    :refresh="refreshFromTop"
    :refresh-blocked="pagedReader || searchOpen || pullRefreshBlocked || libraryRefreshing"
    :refreshing="refreshing || libraryRefreshing"
    :load-more="loadMore"
    :retry-load-more="retryLoadMore"
    :loading-blocked="visibility !== 'visible' || Boolean(pending || loadingPrevious || readerProgressDragging)"
    :loading="loadingMore && !pagedReader"
    :has-more="hasMore && !pagedReader"
    :error="pagedReader ? undefined : loadMoreFailure"
    :previous-error="loadPreviousFailure"
    :reached-end="reachedEnd && !pagedReader"
    :has-previous="!pagedReader && (hasPrevious || loadingPrevious)"
    :active="viewActive?.value !== false"
    :show-load-hint="page.kind !== 'reader'"
    :preload-on-scroll="page.kind === 'catalog'"
    :preload-distance="reader ? 180 : 760"
    :load-interval="900"
    :can-preload="canPreloadAtBottom"
    :preload-direction="readerPreloadDirection"
    :end-indicator-class="{ 'reader-end-reveal': Boolean(reader && chromeVisible) }"
    :data-theme="theme"
    :lang="locale"
    role="region"
    aria-label="Better EH"
    tabindex="0"
  >
    <template #header>
      <AppNavigation
        ref="header"
        :routing="routing"
        :search-panel="gallerySearch"
        :complete-tags="adapter.completeTags"
        :visible="chromeVisible"
        :desktop="desktopNavigation"
        :is-reader="Boolean(reader)"
        :reader-title="reader?.title"
        :busy="busy"
        :refresh-blocked="refreshBlocked || libraryRefreshing"
        :refreshing="refreshing || libraryRefreshing"
        :opening-native="openingNative?.value"
        :can-bookmark="Boolean(readingGallery)"
        :saved-for-later="savedForLater"
        :bookmarks-busy="bookmarksBusy"
        @navigate="activate"
        @toggle-bookmark="toggleReadLater($event.currentTarget, readingGallery)"
      />
    </template>

    <template #default="{ viewport, preserveEdgePosition }">
      <AppPageContent
        :navigation="navigation"
        :routing="routing"
        :library="galleryLibrary"
        :reader-ui="readerUi"
        :gallery-search="gallerySearch"
        :sync-settings="syncSettings"
        :load-reader-image="storage.loadReaderImage"
        :viewport="viewport"
        :preserve-edge-position="preserveEdgePosition"
        :native-link="nativeLink"
        :active="viewActive?.value !== false"
        :desktop="desktopNavigation"
        :busy="busy"
        @navigate="activate"
      />
    </template>
    <template #after-content>
      <PageLinks
        v-if="(page.kind === 'catalog' || page.kind === 'gallery') && (page.previous || page.next || footerJump)"
        :previous="page.previous"
        :next="page.next"
        @navigate="activate"
      >
        <CatalogJumpButton
          v-if="footerJump"
          :key="navigation.currentUrl.value"
          :jump="footerJump"
          :navigation="navigation"
        />
      </PageLinks>
    </template>
    <template #after="{ pullOffset }">
      <AppReaderControls
        :viewport="app"
        :navigation="navigation"
        :reader-ui="readerUi"
        :reader-total="readerTotal"
        :desktop="desktopNavigation"
        :active="viewActive?.value !== false"
      />
      <AppGalleryOverlays :gallery-search="gallerySearch" :library="galleryLibrary" @navigate="activate" />
      <Message
        as="div"
        v-if="openingNative?.value || pending"
        :class="!openingNative?.value && refreshing && pullOffset > 0 ? 'sr-only' : 'loading-note'"
      >
        <LoadingSpinner :size="17" aria-hidden="true" />
        {{
          openingNative?.value
            ? t("navigation.native.opening")
            : seekingReader
              ? t("reader.navigation.seeking")
              : returningToStart
                ? t("reader.navigation.returnFirst")
                : refreshing
                  ? t("common.status.refreshing")
                  : t("common.status.loading")
        }}
      </Message>
    </template>
  </InfiniteScroll>
  <NativeFrameNotice
    v-if="frameNotice?.value"
    :notice="frameNotice.value"
    :viewport="app"
    @dismiss="frameNotice.value = undefined"
  />
  <!-- 在 iOS 上，点按正在惯性滚动的内容可能只会停住滚动，不会触发点击。 -->
  <BackToTopButton
    :visible="showBackToTop && !reader"
    :data-theme="theme"
    :lang="locale"
    :title="backToTopTitle"
    :disabled="Boolean(pending)"
    @click="backToTop"
  />
</template>
