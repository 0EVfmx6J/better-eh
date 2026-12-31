<script setup lang="ts">
import {
  Ellipsis,
  Menu,
  X,
  Play,
  Pause,
  ListOrdered,
  Images,
  Maximize,
  Minimize,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCw,
} from "@lucide/vue";
import { useMediaQuery, useEventListener } from "@vueuse/core";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import type { useNavigation } from "../composables/useNavigation";
import type { useReader } from "../composables/useReader";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";
import { shortcutKey, usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import PageJumpDialog from "./base/PageJumpDialog.vue";
import ReaderChapterRail from "./ReaderChapterRail.vue";
import ReaderMode from "./ReaderMode.vue";
import ReaderProgress from "./ReaderProgress.vue";
import ReaderRail from "./ReaderRail.vue";

const props = defineProps<{
  /**
   * 当前章节、画廊地址和跳转操作。
   */
  navigation: ReturnType<typeof useNavigation>;
  /**
   * 阅读器所在的滚动容器。
   */
  viewport: HTMLElement | null;
  /**
   * 阅读菜单、进度条、章节选择及图片预览状态。
   */
  readerUi: ReturnType<typeof useReader>;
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
  readerIndex,
  readerGalleryUrl,
  pending,
  seekingReader,
  retryNavigation,
} = props.navigation;
const {
  readerChrome,
  chromeVisible,
  readerProgressDragging,
  readerDisplayIndex,
  readerSeekFailure,
  showBackToTop,
  backToTopTitle,
  backToTop,
  toggleReaderChrome,
  selectReaderChapter,
  previewReaderPage,
  clearReaderPreview,
  playing,
  paged,
  spread,
  turnByDirection,
  imageStatus,
  currentFrame: current,
  pageRange,
  retryImage,
  loadOriginalImage,
  seek,
} = props.readerUi;
const prefs = usePreferencesStore();
const messages = useMessageStore();
const gallery = computed(() => {
  const page = reader.value;
  const href = page && readerGalleryUrl(page);
  if (page && href && props.readerTotal) {
    return { href, pages: props.readerTotal, title: page.title };
  }
  return undefined;
});
const chapterToggle = useTemplateRef("chapterToggle");
const chapterRail = useTemplateRef("chapterRail");
const chaptersOpen = shallowRef(false);
const showThumbnails = shallowRef(prefs.options.thumbnails);
const railVisible = computed(
  () => chromeVisible.value && props.active && props.readerUi.visibility.value === "visible",
);
const thumbnailsOpen = computed(() => showThumbnails.value && !chaptersOpen.value);

function closeChapters() {
  chaptersOpen.value = false;
  chapterToggle.value?.focus({ preventScroll: true });
}

async function toggleChapters(event: MouseEvent) {
  if (chaptersOpen.value) {
    closeChapters();
    return;
  }
  chaptersOpen.value = true;
  if (event.detail === 0) {
    await nextTick();
    chapterRail.value?.focusBook(readerChapter.value + 1);
  }
}

function toggleThumbnails() {
  showThumbnails.value = !thumbnailsOpen.value;
  chaptersOpen.value = false;
}

async function chooseChapter(chapter: number) {
  if (pending.value) {
    return;
  }
  if (chapter === readerChapter.value || (await selectReaderChapter(chapter))) {
    if (chaptersOpen.value) {
      closeChapters();
    }
  }
}

function retryReaderNavigation() {
  const request = readerSeekFailure.value;
  if (request?.mode === "queue-chapter" && request.queue && chaptersOpen.value) {
    void chooseChapter(request.queue.chapter);
  } else {
    retryNavigation();
  }
}

const jump = shallowRef(false);
const more = shallowRef(false);
const compact = useMediaQuery("(max-width: 579px)");
const fullscreen = shallowRef(false);
const canFullscreen = Boolean(document.fullscreenEnabled);
const actions = computed(() => {
  const buttons = [{ icon: RotateCw, label: t("reader.image.reload"), run: reload }];
  if (canFullscreen) {
    buttons.unshift({
      icon: fullscreen.value ? Minimize : Maximize,
      label: fullscreen.value ? t("reader.display.exitFullscreen") : t("reader.display.fullscreen"),
      run: toggleScreen,
    });
  }
  return buttons;
});
const hasMoreActions = computed(() => compact.value || spread.value || Boolean(current.value?.originalHref));
function openJump() {
  jump.value = Boolean(props.readerTotal);
}
async function toggleScreen() {
  try {
    if (fullscreen.value) {
      await document.exitFullscreen();
    } else {
      await props.viewport?.requestFullscreen();
    }
  } catch {
    messages.error(t("reader.display.noFullscreen"));
  }
}
useEventListener(document, "fullscreenchange", () => {
  fullscreen.value = Boolean(props.viewport?.matches(":fullscreen"));
});
watch(readerSeekFailure, (error) => {
  if (error) {
    readerChrome.value = true;
  }
});
watch([chromeVisible, readingQueue], () => {
  chaptersOpen.value = false;
});
watch([chromeVisible, readerChapter], () => {
  showThumbnails.value = prefs.options.thumbnails;
});
watch([reader, () => props.active, hasMoreActions], ([page, active, hasActions]) => {
  if (!page || !active) {
    jump.value = false;
  }
  if (!page || !active || !hasActions) {
    more.value = false;
  }
});
function reload() {
  if (current.value) {
    void retryImage(current.value);
  }
}
useEventListener(window, "keydown", (event) => {
  if (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    chaptersOpen.value &&
    railVisible.value &&
    !props.viewport?.querySelector("dialog[open]")
  ) {
    event.preventDefault();
    closeChapters();
    return;
  }
  const key = shortcutKey(event);
  if (!key || !reader.value || !props.active || !prefs.options.shortcuts || event.defaultPrevented) {
    return;
  }
  const target = event.composedPath()[0];
  if (
    props.viewport?.querySelector("dialog[open]") ||
    (target instanceof Element &&
      (target.closest("input,select,textarea,[contenteditable]") ||
        (event.key === " " && target.closest("button,a[href]"))))
  ) {
    return;
  }
  const keys = paged.value ? prefs.readerKeys : prefs.keys;
  if (key === keys.previous) {
    turnByDirection(-1);
  } else if (key === keys.next) {
    turnByDirection(1);
  } else if (key === keys.jump) {
    openJump();
  } else if (key === keys.retry) {
    reload();
  } else if (key === keys.play && !event.repeat) {
    playing.value = !playing.value;
  } else if (key === keys.fullscreen && canFullscreen && !event.repeat) {
    void toggleScreen();
  } else {
    return;
  }
  event.preventDefault();
});
</script>

<template>
  <Button
    appearance="icon"
    v-if="reader && desktop"
    class="reader-menu-toggle"
    :label="readerChrome ? t('reader.toolbar.hide') : t('reader.toolbar.show')"
    :aria-expanded="readerChrome"
    aria-controls="better-eh-masthead better-eh-reader-progress"
    @click="toggleReaderChrome"
    :icon="readerChrome ? X : Menu"
    :icon-size="21"
  />
  <ReaderProgress
    v-if="reader"
    v-show="chromeVisible"
    :class="{ 'has-reading-queue': readingQueue?.length }"
    v-model:dragging="readerProgressDragging"
    :active-chapter="readerChapter"
    :current-page="readerDisplayIndex"
    :page-range="pageRange"
    :rtl="prefs.readerRtl"
    :total-pages="readerTotal"
    :visible="chromeVisible && active"
    :gallery-href="readerGalleryUrl(reader) ?? currentUrl"
    :pending="Boolean(pending)"
    :seeking-reader="seekingReader"
    :error="readerSeekFailure?.message"
    :thumbnails="readerUi.thumbnails"
    @retry="retryReaderNavigation"
    @preview="previewReaderPage"
    @cancel-preview="clearReaderPreview"
    @jump="openJump"
  >
    <ReaderChapterRail
      v-if="chaptersOpen && railVisible && readingQueue"
      ref="chapterRail"
      :chapters="readingQueue"
      :active-chapter="readerChapter"
      :pending="Boolean(pending)"
      @choose="chooseChapter"
    />
    <ReaderRail
      v-else-if="thumbnailsOpen && railVisible && gallery"
      :key="gallery.href"
      :gallery="gallery"
      :chapter="readerChapter"
      :index="readerIndex"
      :thumbnails="readerUi.thumbnails"
      :image-status="imageStatus"
      @seek="seek"
    />
    <div class="reader-tools" role="group" :aria-label="t('reader.toolbar.title')">
      <Button
        v-if="readingQueue?.length"
        ref="chapterToggle"
        appearance="icon"
        :icon="ListOrdered"
        :label="chaptersOpen ? t('reader.chapters.collapse') : t('reader.chapters.expand')"
        :aria-expanded="chaptersOpen"
        aria-controls="better-eh-reader-chapters"
        @click="toggleChapters"
        tooltip
      />
      <Button
        v-if="gallery"
        appearance="icon"
        :icon="Images"
        :label="t('reader.toolbar.thumbnails')"
        :aria-expanded="thumbnailsOpen"
        @click="toggleThumbnails"
        tooltip
      />
      <ReaderMode :compact="compact" />
      <Button
        v-if="paged"
        appearance="icon"
        :icon="prefs.options.vertical ? ArrowUp : ArrowLeft"
        :label="prefs.options.vertical ? t('reader.navigation.up') : t('reader.navigation.left')"
        @click="turnByDirection(-1)"
      />
      <Button
        v-else
        appearance="icon"
        :icon="ArrowUp"
        :label="backToTopTitle"
        :disabled="!showBackToTop || Boolean(pending)"
        tooltip
        @click="backToTop"
      />
      <Button
        appearance="icon"
        :icon="playing ? Pause : Play"
        :label="playing ? t('reader.playback.pause') : t('reader.playback.start')"
        :aria-pressed="playing"
        @click="playing = !playing"
        tooltip
      />
      <Button
        v-if="paged"
        appearance="icon"
        :icon="prefs.options.vertical ? ArrowDown : ArrowRight"
        :label="prefs.options.vertical ? t('reader.navigation.down') : t('reader.navigation.right')"
        @click="turnByDirection(1)"
      />
      <template v-if="!compact">
        <Button
          v-for="(action, index) in actions"
          :key="index"
          appearance="icon"
          :icon="action.icon"
          :label="action.label"
          @click="action.run()"
          tooltip
        />
      </template>
      <Button
        v-if="hasMoreActions"
        appearance="icon"
        :icon="Ellipsis"
        :label="t('reader.toolbar.more')"
        aria-haspopup="dialog"
        @click="more = true"
        tooltip
      />
    </div>
  </ReaderProgress>
  <Dialog
    v-if="more && reader"
    class="confirmation-dialog"
    :aria-label="t('reader.toolbar.more')"
    @dismiss="more = false"
  >
    <div class="reader-more confirmation-content">
      <div class="flex items-center justify-between pl-2">
        <h2>{{ t("reader.toolbar.options") }}</h2>
        <Button appearance="icon" :label="t('reader.toolbar.close')" :icon="X" @click="more = false" />
      </div>
      <template v-if="compact">
        <Button
          v-for="(action, index) in actions"
          :key="index"
          :icon="action.icon"
          :text="action.label"
          @click="
            more = false;
            action.run();
          "
        />
      </template>
      <Button
        v-if="current?.originalHref"
        :icon="Images"
        :text="t('reader.toolbar.original')"
        @click="
          more = false;
          loadOriginalImage(current);
        "
      />
      <Button
        v-if="spread"
        :icon="RotateCw"
        :text="t('reader.toolbar.realign')"
        @click="
          more = false;
          prefs.options.cover = !prefs.options.cover;
        "
      />
    </div>
  </Dialog>
  <PageJumpDialog v-if="jump" :page="readerIndex" :total="readerTotal" @dismiss="jump = false" @jump="seek" />
</template>
