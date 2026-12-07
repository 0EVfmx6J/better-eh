<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed } from "vue";
import type { ReaderImageLoader } from "@better-eh/core";
import type { useAppRouting } from "../composables/useAppRouting";
import type { useGalleryLibrary } from "../composables/useGalleryLibrary";
import type { useGallerySearch } from "../composables/useGallerySearch";
import type { useNavigation } from "../composables/useNavigation";
import type { useReader } from "../composables/useReader";
import { useReadingLibraryStore } from "../stores/reading-library";
import { librarySections, libraryUrl } from "../utils/reading-library-route";
import CatalogPage from "./CatalogPage.vue";
import GalleryDetail from "./GalleryDetail.vue";
import ReaderPages from "./ReaderPages.vue";
import ReadingLibraryPage from "./ReadingLibraryPage.vue";
import SyncSettingsPage from "./SyncSettingsPage.vue";
import TagsPanel from "./TagsPanel.vue";
import type { SyncSettingsControls } from "./types/sync-settings";

const props = defineProps<{
  /**
   * 当前路由、内容换页状态以及原站数据操作。
   */
  navigation: Pick<
    ReturnType<typeof useNavigation>,
    | "page"
    | "navigate"
    | "currentUrl"
    | "pending"
    | "failure"
    | "restoringReader"
    | "activeReader"
    | "loadPreviousFailure"
    | "readerRevision"
    | "readerPages"
    | "retryNavigation"
    | "retryLoadMore"
    | "commitTagChange"
    | "updateGalleryFavorite"
    | "loadGalleryComments"
    | "refreshGalleryComments"
    | "loadGalleryCommentTotal"
    | "loadReaderThumbnails"
    | "showReaderFrame"
  >;
  /**
   * 画廊阅读入口及对原站评论链接的处理。
   */
  routing: Pick<
    ReturnType<typeof useAppRouting>,
    "home" | "galleryReadHref" | "openCommentLink" | "startGalleryReading"
  >;
  /**
   * 列表选择和本地阅读记录操作。
   */
  library: Pick<
    ReturnType<typeof useGalleryLibrary>,
    | "selectingGalleries"
    | "readingGallery"
    | "galleryProgress"
    | "savedForLater"
    | "catalogLists"
    | "savedCatalogHrefs"
    | "cardActionSheet"
    | "openCardActionSheet"
    | "toggleReadLater"
    | "saveSelectedForLater"
    | "requestRemoval"
    | "readAll"
  >;
  /**
   * 供阅读器正文使用的虚拟帧、预加载和图像恢复状态。
   */
  readerUi: Pick<
    ReturnType<typeof useReader>,
    | "readerSeekFailure"
    | "readerFrames"
    | "scrollY"
    | "returningToTop"
    | "readerPagesAhead"
    | "readerPagesBehind"
    | "readerProgressDragging"
    | "readerBuffer"
    | "brokenImages"
    | "imageRetryErrors"
    | "retryingImages"
    | "markBroken"
    | "rememberImage"
    | "retryImage"
    | "loadOriginalImage"
  >;
  /**
   * 详情页的标签选择状态和点击处理。
   */
  gallerySearch: Pick<ReturnType<typeof useGallerySearch>, "tagSearch" | "openTagSearch">;
  /**
   * 当前设备提供的同步设置操作。
   */
  syncSettings?: SyncSettingsControls;
  /**
   * 可选的正文图片缓存读取方法。
   */
  loadReaderImage?: ReaderImageLoader;
  /**
   * 外层滚动组件提供的实际视口。
   */
  viewport: HTMLElement | null;
  /**
   * 测量图片或加载正文变化时，保持当前正文位置。
   */
  preserveEdgePosition: () => Promise<boolean>;
  /**
   * 将站内地址转换成打开原站的链接。
   */
  nativeLink?: (href: string) => string;
  /**
   * Better EH 当前是否可交互。
   */
  active: boolean;
  /**
   * 是否采用桌面布局。
   */
  desktop: boolean;
  /**
   * 是否有导航或连续加载正在进行。
   */
  busy: boolean;
}>();
const emit = defineEmits<{
  /**
   * 将站内链接交给应用导航。
   */
  navigate: [event: MouseEvent, href: string];
}>();
const {
  page,
  navigate,
  currentUrl,
  pending,
  failure,
  restoringReader,
  activeReader: reader,
  loadPreviousFailure,
  readerRevision,
  retryNavigation,
  retryLoadMore,
  commitTagChange,
} = props.navigation;
const { home, galleryReadHref, openCommentLink, startGalleryReading } = props.routing;
const {
  selectingGalleries,
  readingGallery,
  galleryProgress,
  savedForLater,
  catalogLists,
  savedCatalogHrefs,
  cardActionSheet,
  openCardActionSheet,
  toggleReadLater,
  saveSelectedForLater,
  requestRemoval,
  readAll,
} = props.library;
const {
  readerSeekFailure,
  readerFrames,
  scrollY,
  returningToTop,
  readerPagesAhead,
  readerPagesBehind,
  readerProgressDragging,
  readerBuffer,
  brokenImages,
  imageRetryErrors,
  retryingImages,
  markBroken,
  rememberImage,
  retryImage,
  loadOriginalImage,
} = props.readerUi;
const { tagSearch, openTagSearch } = props.gallerySearch;
const { sectionErrors, bookmarksBusy } = storeToRefs(useReadingLibraryStore());
const libraryError = computed(() => sectionErrors.value.progress ?? sectionErrors.value.later);
</script>

<template>
  <div v-if="failure && !readerSeekFailure" class="notice flex flex-wrap items-center gap-3" role="alert">
    <span class="grow">{{ failure.message }}</span>
    <button type="button" class="pill" @click="retryNavigation">重试</button>
    <a v-if="nativeLink" class="pill" :href="nativeLink(failure.url)">打开原站</a>
  </div>
  <p v-if="(page.kind === 'catalog' || readingGallery) && libraryError" class="notice" role="status">
    {{ libraryError }}
  </p>

  <CatalogPage
    v-if="page.kind === 'catalog'"
    v-model:selecting="selectingGalleries"
    :page="page"
    :items="catalogLists.items"
    :featured="catalogLists.featured"
    :list-key="currentUrl"
    :saved-hrefs="savedCatalogHrefs"
    :busy="bookmarksBusy"
    :desktop="desktop"
    :pending-url="pending"
    :open-action-href="cardActionSheet?.gallery.href"
    @navigate="(event, href) => emit('navigate', event, href)"
    @change-filters="(href, source) => navigate(href ?? currentUrl, 'push', undefined, undefined, source)"
    @save-selected="saveSelectedForLater"
    @toggle-read-later="(event, gallery) => toggleReadLater(event.currentTarget, gallery)"
    @open-actions="openCardActionSheet"
  />
  <GalleryDetail
    v-else-if="page.kind === 'gallery'"
    :page="page"
    :gallery-progress="galleryProgress"
    :gallery-read-href="galleryReadHref"
    :saved-for-later="savedForLater"
    :bookmarks-busy="bookmarksBusy"
    :active-tag="tagSearch?.tag"
    :active="active"
    :update-favorite="navigation.updateGalleryFavorite"
    :load-comments="navigation.loadGalleryComments"
    :refresh-comments="navigation.refreshGalleryComments"
    :load-comment-total="navigation.loadGalleryCommentTotal"
    @navigate="(event, href) => emit('navigate', event, href)"
    @open-comment-link="openCommentLink"
    @start-reading="startGalleryReading"
    @toggle-bookmark="toggleReadLater($event.currentTarget, readingGallery)"
    @tag="openTagSearch"
  />
  <TagsPanel
    v-else-if="page.kind === 'tags'"
    :key="currentUrl"
    :page="page"
    :commit="commitTagChange"
    @navigate="(event, href) => emit('navigate', event, href)"
  />

  <ReadingLibraryPage
    v-else-if="page.kind === 'library'"
    :key="page.section"
    v-model:selecting="selectingGalleries"
    :section="page.section"
    :starting-reading="Boolean(pending)"
    :desktop="desktop"
    :open-action-href="cardActionSheet?.gallery.href"
    @navigate="(event, href) => emit('navigate', event, href)"
    @open-actions="openCardActionSheet"
    @remove="(change, event, title) => requestRemoval(change, event.currentTarget, title)"
    @read-all="readAll"
  />

  <SyncSettingsPage v-else-if="page.kind === 'sync-settings'" :settings="syncSettings" />

  <section v-else-if="page.kind === 'rate-limited'" class="notice">
    <h1>{{ page.title }}</h1>
    <p>你仍可从浏览历史或稍后阅读打开已缓存的画廊和阅读页。</p>
    <div class="flex flex-wrap gap-2">
      <a
        v-for="(label, section) in librarySections"
        :key="section"
        class="pill"
        :href="libraryUrl(home, section)"
        @click="emit('navigate', $event, libraryUrl(home, section))"
      >
        {{ label }}
      </a>
    </div>
  </section>

  <ReaderPages
    v-else
    :key="readerRevision"
    :ref="navigation.readerPages"
    :title="reader?.title"
    :frames="readerFrames"
    :viewport="viewport"
    :preserve-edge-position="preserveEdgePosition"
    :active="active"
    :load-thumbnails="navigation.loadReaderThumbnails"
    :load-reader-image="loadReaderImage"
    :scroll-top="scrollY"
    :track-position="!pending && !restoringReader"
    :returning-to-top="returningToTop"
    :pages-ahead="readerPagesAhead"
    :pages-behind="readerPagesBehind"
    :preload-paused="readerProgressDragging"
    :buffer="readerBuffer"
    :busy="busy"
    :broken-images="brokenImages"
    :image-retry-errors="imageRetryErrors"
    :retrying-images="retryingImages"
    :load-previous-failure="loadPreviousFailure"
    :native-link="nativeLink"
    @retry-previous="retryLoadMore('previous')"
    @image-error="markBroken"
    @image-load="rememberImage"
    @retry-image="retryImage"
    @load-original-image="loadOriginalImage"
    @show-page="navigation.showReaderFrame"
  />
</template>
