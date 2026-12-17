<script setup lang="ts">
import {
  Ellipsis,
  Menu,
  X,
  Play,
  Pause,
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
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import type { useNavigation } from "../composables/useNavigation";
import type { useReader } from "../composables/useReader";
import { useMessageStore } from "../stores/message";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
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
  showBackToTop,
  backToTopTitle,
  backToTop,
  toggleReaderChrome,
  selectReaderChapter,
  previewReaderPage,
  clearReaderPreview,
} = props.readerUi;
const prefs = usePreferencesStore();
const messages = useMessageStore();
const { readerIndex, readerGalleryUrl } = props.navigation;
const { playing, paged, spread, turnByDirection, visibleFrames, retryImage, loadOriginalImage, seek } = props.readerUi;
const gallery = computed(() => {
  const page = reader.value;
  const href = page && readerGalleryUrl(page);
  if (page && href && props.readerTotal) {
    return { href, pages: props.readerTotal, title: page.title };
  }
  return undefined;
});
function imageStatus(index: number) {
  const frame = props.readerUi.readerFrames.value.find(
    (item) => item.chapter === readerChapter.value && item.index === index,
  );
  if (!frame) {
    return;
  }
  if (props.readerUi.retryingImages.has(frame.href)) {
    return "加载中";
  }
  if (props.readerUi.brokenImages.has(frame.href)) {
    return "加载失败";
  }
  if (props.readerUi.sizes.has(frame.image)) {
    return "已加载";
  }
  return "待加载";
}
const pageRange = computed(() => {
  const [first, second] = visibleFrames.value;
  if (!first || !second || props.readerUi.readerPreview.value !== undefined) {
    return undefined;
  }
  return prefs.readerRtl ? [second.index, first.index].join("–") : [first.index, second.index].join("–");
});
const current = computed(() => visibleFrames.value.find((frame) => frame.index === readerIndex.value));
const rail = shallowRef(prefs.options.thumbnails);
const jump = shallowRef(false);
const more = shallowRef(false);
const compact = useMediaQuery("(max-width: 579px)");
const hasMoreActions = computed(() => compact.value || spread.value || Boolean(current.value?.originalHref));
const number = shallowRef(1);
const jumpInput = useTemplateRef("jumpInput");
const fullscreen = shallowRef(false);
const canFullscreen = Boolean(document.fullscreenEnabled);
function openJump() {
  if (!props.readerTotal) {
    return;
  }
  number.value = readerIndex.value;
  jump.value = true;
}
function submitJump() {
  if (number.value >= 1 && number.value <= props.readerTotal && Number.isInteger(number.value)) {
    jump.value = false;
    seek(number.value);
  }
}
async function toggleScreen() {
  try {
    if (fullscreen.value) {
      await document.exitFullscreen();
    } else {
      await props.viewport?.requestFullscreen();
    }
  } catch {
    messages.error("当前浏览器无法进入全屏。");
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
watch([chromeVisible, readerChapter], () => {
  rail.value = prefs.options.thumbnails;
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
    !reader.value ||
    !props.active ||
    !prefs.options.shortcuts ||
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  ) {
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
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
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
    :label="readerChrome ? '隐藏阅读菜单' : '显示阅读菜单'"
    :aria-expanded="readerChrome"
    aria-controls="better-eh-masthead better-eh-reader-progress"
    @click="toggleReaderChrome"
    :icon="readerChrome ? X : Menu"
    :icon-size="21"
  />
  <ReaderProgress
    v-if="reader"
    v-show="chromeVisible"
    v-model:chapters-open="chaptersOpen"
    v-model:dragging="readerProgressDragging"
    :chapters="readingQueue"
    :active-chapter="readerChapter"
    :current-page="readerDisplayIndex"
    :page-range="pageRange"
    :rtl="prefs.readerRtl"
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
    @jump="openJump"
  >
    <ReaderRail
      v-if="rail && chromeVisible && active && gallery && readerUi.visibility.value === 'visible'"
      :key="gallery.href"
      :gallery="gallery"
      :chapter="readerChapter"
      :index="readerIndex"
      :read="navigation.loadReaderThumbnails"
      :image-status="imageStatus"
      @seek="seek"
    />
    <div class="reader-tools" role="group" aria-label="阅读工具">
      <Button
        v-if="gallery"
        appearance="icon"
        :icon="Images"
        label="缩略图导航"
        :aria-expanded="rail"
        @click="rail = !rail"
        tooltip
      />
      <ReaderMode :compact="compact" />
      <Button
        v-if="paged"
        appearance="icon"
        :icon="prefs.options.vertical ? ArrowUp : ArrowLeft"
        :label="prefs.options.vertical ? '向上翻页' : '向左翻页'"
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
        :label="playing ? '暂停自动阅读' : '自动阅读'"
        :aria-pressed="playing"
        @click="playing = !playing"
        tooltip
      />
      <Button
        v-if="paged"
        appearance="icon"
        :icon="prefs.options.vertical ? ArrowDown : ArrowRight"
        :label="prefs.options.vertical ? '向下翻页' : '向右翻页'"
        @click="turnByDirection(1)"
      />
      <Button
        v-if="canFullscreen && !compact"
        appearance="icon"
        :icon="fullscreen ? Minimize : Maximize"
        :label="fullscreen ? '退出全屏' : '全屏阅读'"
        @click="toggleScreen"
        tooltip
      />
      <Button v-if="!compact" appearance="icon" :icon="RotateCw" label="重载当前图片" @click="reload" tooltip />
      <Button
        v-if="hasMoreActions"
        appearance="icon"
        :icon="Ellipsis"
        label="更多阅读操作"
        aria-haspopup="dialog"
        @click="more = true"
        tooltip
      />
    </div>
  </ReaderProgress>
  <Dialog v-if="more && reader" class="confirmation-dialog" aria-label="更多阅读操作" @dismiss="more = false">
    <div class="reader-more confirmation-content">
      <div class="flex items-center justify-between pl-2">
        <h2>阅读操作</h2>
        <Button appearance="icon" label="关闭阅读操作" :icon="X" @click="more = false" />
      </div>
      <Button
        v-if="compact && canFullscreen"
        :icon="fullscreen ? Minimize : Maximize"
        :text="fullscreen ? '退出全屏' : '全屏阅读'"
        @click="
          more = false;
          toggleScreen();
        "
      />
      <Button
        v-if="compact"
        :icon="RotateCw"
        text="重载当前图片"
        @click="
          more = false;
          reload();
        "
      />
      <Button
        v-if="current?.originalHref"
        :icon="Images"
        text="加载当前页原图"
        @click="
          more = false;
          loadOriginalImage(current);
        "
      />
      <Button
        v-if="spread"
        :icon="RotateCw"
        text="错位修正"
        @click="
          more = false;
          prefs.options.cover = !prefs.options.cover;
        "
      />
    </div>
  </Dialog>
  <Dialog
    v-if="jump"
    class="confirmation-dialog"
    aria-label="跳到指定页"
    @dismiss="jump = false"
    @opened="jumpInput?.select()"
  >
    <form class="rail-jump grid gap-[18px] p-[20px] text-[16px]" @submit.prevent="submitJump">
      <label class="grid gap-[10px] font-semibold"
        >跳到指定页（1–{{ readerTotal }}）<input
          autofocus
          class="form-field font-normal"
          ref="jumpInput"
          v-model.number="number"
          type="number"
          inputmode="numeric"
          required
          min="1"
          :max="readerTotal"
      /></label>
      <div class="flex justify-end gap-2">
        <Button text="取消" @click="jump = false" /><Button type="submit" variant="primary" text="跳转" />
      </div>
    </form>
  </Dialog>
</template>
