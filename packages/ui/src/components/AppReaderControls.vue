<script setup lang="ts">
import { Menu, X } from "@lucide/vue";
import type { useNavigation } from "../composables/useNavigation";
import type { useReader } from "../composables/useReader";
import ReaderProgress from "./ReaderProgress.vue";

const props = defineProps<{
  /**
   * 当前章节、画廊地址和跳转操作。
   */
  navigation: Pick<
    ReturnType<typeof useNavigation>,
    | "activeReader"
    | "readingQueue"
    | "readerChapter"
    | "readerGalleryUrl"
    | "currentUrl"
    | "pending"
    | "seekingReader"
    | "loadReaderThumbnails"
    | "retryNavigation"
  >;
  /**
   * 阅读菜单、进度条、章节选择及图片预览状态。
   */
  readerUi: Pick<
    ReturnType<typeof useReader>,
    | "readerChrome"
    | "chromeVisible"
    | "chaptersOpen"
    | "readerProgressDragging"
    | "readerDisplayIndex"
    | "readerSeekFailure"
    | "toggleReaderChrome"
    | "selectReaderChapter"
    | "previewReaderPage"
    | "clearReaderPreview"
  >;
  /**
   * 阅读器用于显示进度的总页数。
   */
  readerTotal: number;
  /**
   * 桌面上显示独立的阅读菜单按钮。
   */
  desktop: boolean;
  /**
   * 增强界面隐藏时暂停进度条预览。
   */
  active: boolean;
}>();
const {
  activeReader: reader,
  readingQueue,
  readerChapter,
  currentUrl,
  pending,
  seekingReader,
  retryNavigation,
} = props.navigation;
const {
  readerChrome,
  chromeVisible,
  chaptersOpen,
  readerProgressDragging,
  readerDisplayIndex,
  readerSeekFailure,
  toggleReaderChrome,
  selectReaderChapter,
  previewReaderPage,
  clearReaderPreview,
} = props.readerUi;
</script>

<template>
  <button
    v-if="reader && desktop"
    class="icon-button reader-menu-toggle"
    type="button"
    :aria-label="readerChrome ? '隐藏阅读菜单' : '显示阅读菜单'"
    :aria-expanded="readerChrome"
    aria-controls="better-eh-masthead better-eh-reader-progress"
    @click="toggleReaderChrome"
  >
    <X v-if="readerChrome" :size="21" aria-hidden="true" />
    <Menu v-else :size="21" aria-hidden="true" />
  </button>
  <ReaderProgress
    v-if="reader"
    v-show="chromeVisible"
    v-model:chapters-open="chaptersOpen"
    v-model:dragging="readerProgressDragging"
    :chapters="readingQueue"
    :active-chapter="readerChapter"
    :current-page="readerDisplayIndex"
    :total-pages="readerTotal"
    :visible="chromeVisible && active"
    :gallery-href="navigation.readerGalleryUrl(reader) ?? currentUrl"
    :pending="Boolean(pending)"
    :seeking-reader="seekingReader"
    :error="readerSeekFailure?.message"
    :open-chapter="selectReaderChapter"
    :load-thumbnails="navigation.loadReaderThumbnails"
    @retry="retryNavigation"
    @preview="previewReaderPage"
    @cancel-preview="clearReaderPreview"
  />
</template>
