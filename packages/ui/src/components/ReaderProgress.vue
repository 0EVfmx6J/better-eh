<script setup lang="ts">
import { ChevronDown, ChevronUp } from "@lucide/vue";
import { useEventListener, useResizeObserver, useTimeoutFn } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowRef, useTemplateRef, watch } from "vue";
import type { ReadingGallery, Thumbnail } from "@better-eh/core";
import { useThumbnailBatch } from "../composables/useThumbnailBatch";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import LoadingSpinner from "./LoadingSpinner.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const props = defineProps<{
  /**
   * 阅读队列中的画廊，顺序就是章节播放顺序。
   */
  chapters?: readonly ReadingGallery[];
  /**
   * 进度条当前显示的章节索引。
   */
  activeChapter: number;
  /**
   * 进度条当前显示的页码，也可能是尚未提交的预览。
   */
  currentPage: number;
  /**
   * 双页模式实际显示的页码范围。
   */
  pageRange?: string;
  /**
   * 从右向左翻页时，起点和缩略图预览都跟随滑块方向。
   */
  rtl: boolean;
  /**
   * 用于进度条上限的总页数。
   */
  totalPages: number;
  /**
   * 当前控件是否显示。
   */
  visible: boolean;
  /**
   * 对应画廊的详情页地址。
   */
  galleryHref: string;
  /**
   * 页面切换或操作还在等待请求结果。
   */
  pending: boolean;
  /**
   * 阅读器正在定位到新的页码。
   */
  seekingReader: boolean;
  /**
   * 最近失败的原因，用来给用户显示重试提示。
   */
  error?: string;
  /**
   * 切换到指定章节，并返回是否成功。
   */
  openChapter: (chapter: number) => Promise<boolean>;
  /**
   * 按章节和页码加载图片预览所需的缩略图。
   */
  loadThumbnails: (chapter: number, index: number, signal: AbortSignal) => Promise<Thumbnail[]>;
}>();
const emit = defineEmits<{
  /**
   * 用户请求再次执行最近失败的操作。
   */
  retry: [];
  /**
   * 直接输入页码。
   */
  jump: [];
  /**
   * 用户移动进度条时递交的预览事件。
   */
  preview: [event: Event];
  /**
   * 结束进度预览并恢复当前阅读位置。
   */
  cancelPreview: [];
}>();
const chaptersOpen = defineModel<boolean>("chaptersOpen", { required: true });
const dragging = defineModel<boolean>("dragging", { required: true });
const dock = useTemplateRef("dock");
// 缩略图和章节的高度会变化，让加载提示与消息始终避开阅读面板。
useResizeObserver(dock, ([entry]) => {
  if (entry) {
    const viewport = entry.target.closest<HTMLElement>(".eh-app");
    viewport?.style.setProperty("--reader-overlay-height", entry.contentRect.height + "px");
  }
});
onScopeDispose(() => dock.value?.closest<HTMLElement>(".eh-app")?.style.removeProperty("--reader-overlay-height"));
const chapterToggle = useTemplateRef("chapterToggle");
const chapterList = useTemplateRef("chapterList");
const pointer = shallowRef<number>();
const disabled = computed(() => props.totalPages < 2 || (props.pending && !props.seekingReader));
const previewPage = computed(() =>
  props.visible && !disabled.value && pointer.value !== undefined ? props.currentPage : undefined,
);
const progress = computed(() => (props.totalPages > 1 ? (props.currentPage - 1) / (props.totalPages - 1) : 0));
const { previews, load, cancel } = useThumbnailBatch((...args) => props.loadThumbnails(...args));
const thumbnails = computed(() => previews.get(props.activeChapter));
const thumbnail = computed(() =>
  previewPage.value === undefined ? undefined : thumbnails.value?.get(previewPage.value),
);
const failedPage = shallowRef<number>();
const { start: scheduleThumbnail, stop: stopThumbnail } = useTimeoutFn(loadThumbnail, 100, { immediate: false });

function loadThumbnail(): void {
  const index = previewPage.value;
  if (index === undefined || failedPage.value === index) {
    return;
  }
  void load(props.activeChapter, index, (success) => {
    if (!success) {
      failedPage.value = index;
    }
    if (previewPage.value !== undefined && previewPage.value !== index) {
      scheduleThumbnail();
    }
  });
}

function startDrag(event: PointerEvent): void {
  if (disabled.value || !event.isPrimary || event.button !== 0) {
    return;
  }
  chaptersOpen.value = false;
  failedPage.value = undefined;
  pointer.value = event.pointerId;
  dragging.value = true;
}

function stopDrag(): void {
  pointer.value = undefined;
  dragging.value = false;
  stopThumbnail();
}

useEventListener(window, ["pointerup", "pointercancel"], (event: PointerEvent) => {
  if (event.pointerId === pointer.value) {
    if (event.type === "pointercancel") {
      emit("cancelPreview");
    }
    stopDrag();
  }
});
useEventListener(window, "blur", () => {
  if (dragging.value) {
    emit("cancelPreview");
    stopDrag();
  }
});
watch(previewPage, (index) => {
  if (index !== undefined) {
    scheduleThumbnail();
  } else {
    stopThumbnail();
  }
});
watch([() => props.visible, disabled], ([visible, blocked]) => {
  if (!visible || blocked) {
    stopDrag();
  }
});
watch(
  () => props.galleryHref,
  () => {
    stopDrag();
    cancel();
    previews.clear();
    failedPage.value = undefined;
  },
);
onScopeDispose(stopDrag);

async function toggleChapterList(): Promise<void> {
  chaptersOpen.value = !chaptersOpen.value;
  await nextTick();
  if (chaptersOpen.value) {
    const list = chapterList.value;
    const active = list?.querySelector<HTMLElement>("[aria-current='true']");
    if (active) {
      list?.scrollTo({ top: active.offsetTop, behavior: "instant" });
    }
  } else {
    chapterToggle.value?.focus({ preventScroll: true });
  }
}

async function selectReaderChapter(chapter: number): Promise<void> {
  if ((await props.openChapter(chapter)) && chaptersOpen.value) {
    await toggleChapterList();
  }
}
</script>

<template>
  <div ref="dock" id="better-eh-reader-progress" class="reader-progress">
    <Message as="div" type="error" v-if="error" class="reader-progress-error">
      <span>{{ error }}</span>
      <Button appearance="compact" @click="emit('retry')" :text="t('common.action.retry')" />
    </Message>
    <section
      v-if="chapters"
      v-show="chaptersOpen"
      id="better-eh-reader-chapters"
      class="reader-chapters"
      aria-labelledby="better-eh-reader-chapters-title"
      @keydown.esc.stop="toggleChapterList"
    >
      <header class="reader-chapters-header">
        <h2 id="better-eh-reader-chapters-title">{{ t("reader.chapters.title") }}</h2>
        <Button
          appearance="icon"
          :label="t('reader.chapters.collapse')"
          aria-controls="better-eh-reader-chapters"
          @click="toggleChapterList"
          :icon="ChevronDown"
        />
      </header>
      <ol ref="chapterList" class="reader-chapter-list">
        <li v-for="(chapter, index) in chapters" :key="chapter.href">
          <Button
            appearance="plain"
            :aria-current="index === activeChapter ? 'true' : undefined"
            :disabled="pending"
            @click="selectReaderChapter(index)"
          >
            <span class="reader-chapter-number">{{ index + 1 }}</span>
            <span>{{ chapter.title }}</span>
          </Button>
        </li>
      </ol>
    </section>
    <div class="reader-dock">
      <slot v-if="!chaptersOpen && !dragging" />
      <div class="reader-progress-bar">
        <div
          class="relative flex min-w-0 flex-1"
          :style="{ '--reader-progress-ratio': progress }"
          :dir="rtl ? 'rtl' : 'ltr'"
        >
          <div
            v-if="previewPage !== undefined"
            dir="ltr"
            class="reader-progress-preview pointer-events-none absolute bottom-[calc(100%+16px)] z-1 w-[108px] overflow-hidden rounded-ui border border-solid border-line bg-surface shadow-lg"
            aria-hidden="true"
          >
            <div class="grid h-[min(132px,28dvh)] place-items-center bg-panel text-muted">
              <ThumbnailTile v-if="thumbnail" :thumb="thumbnail" fill />
              <span v-else-if="failedPage === previewPage || thumbnails?.has(previewPage)" class="text-[14px]">{{
                t("reader.thumbnails.missing")
              }}</span>
              <LoadingSpinner v-else :size="20" />
            </div>
            <div class="px-2 py-1 text-center text-[14px] font-semibold tabular-nums">
              {{ t("common.page.ratio", { page: previewPage, total: totalPages }) }}
            </div>
          </div>
          <input
            type="range"
            min="1"
            :max="Math.max(1, totalPages)"
            :value="currentPage"
            :disabled="disabled"
            :aria-label="t('reader.progress.title')"
            :aria-valuetext="
              totalPages
                ? t('reader.progress.position', { page: currentPage, total: totalPages })
                : t('common.page.number', { page: currentPage })
            "
            @input="emit('preview', $event)"
            @pointerdown="startDrag"
            @pointercancel="emit('cancelPreview')"
          />
        </div>
        <Button
          appearance="plain"
          class="reader-count min-h-[44px] shrink-0 text-center font-semibold tabular-nums"
          :label="t('reader.progress.jump', { page: currentPage })"
          :disabled="disabled"
          @click="emit('jump')"
          >{{ t("common.page.ratio", { page: pageRange || currentPage, total: totalPages || "—" }) }}</Button
        >
        <Button
          appearance="icon"
          v-if="chapters"
          ref="chapterToggle"
          :label="chaptersOpen ? t('reader.chapters.collapse') : t('reader.chapters.expand')"
          :aria-expanded="chaptersOpen"
          aria-controls="better-eh-reader-chapters"
          @click="toggleChapterList"
          :icon="chaptersOpen ? ChevronDown : ChevronUp"
        />
      </div>
    </div>
  </div>
</template>
