<script setup lang="ts">
import { useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, useTemplateRef, watch } from "vue";
import type { useReaderPreviews } from "../composables/useReaderPreviews";
import { t } from "../i18n";
import Button from "./base/Button.vue";
import RetryMessage from "./base/RetryMessage.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const props = defineProps<{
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
   * 按章节和页码加载图片预览所需的缩略图。
   */
  thumbnails: ReturnType<typeof useReaderPreviews>;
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
const pointer = shallowRef<number>();
const disabled = computed(() => props.totalPages < 2 || (props.pending && !props.seekingReader));
const previewPage = computed(() =>
  props.visible && !disabled.value && pointer.value !== undefined ? props.currentPage : undefined,
);
const progress = computed(() => (props.totalPages > 1 ? (props.currentPage - 1) / (props.totalPages - 1) : 0));
const batch = computed(() => props.thumbnails.previews.get(props.activeChapter));
const thumbnail = computed(() => (previewPage.value === undefined ? undefined : batch.value?.get(previewPage.value)));
const failedPage = shallowRef<number>();
watch([previewPage, () => props.activeChapter, props.thumbnails.readerRevision], ([index, chapter], _, cleanup) => {
  if (index === undefined || failedPage.value === index) {
    return;
  }
  let cancel: (() => void) | undefined;
  const timer = setTimeout(() => {
    cancel = props.thumbnails.request(chapter, index, (success) => {
      if (!success) {
        failedPage.value = index;
      }
    });
  }, 100);
  cleanup(() => {
    clearTimeout(timer);
    cancel?.();
  });
});

function startDrag(event: PointerEvent): void {
  if (disabled.value || !event.isPrimary || event.button !== 0) {
    return;
  }
  failedPage.value = undefined;
  pointer.value = event.pointerId;
  dragging.value = true;
}

function stopDrag(): void {
  pointer.value = undefined;
  dragging.value = false;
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
watch([() => props.visible, disabled], ([visible, blocked]) => {
  if (!visible || blocked) {
    stopDrag();
  }
});
watch(
  () => props.galleryHref,
  () => {
    stopDrag();
    failedPage.value = undefined;
  },
);
onScopeDispose(stopDrag);
</script>

<template>
  <div ref="dock" id="better-eh-reader-progress" class="reader-progress">
    <RetryMessage v-if="error" :text="error" class="reader-progress-error" @retry="emit('retry')" />
    <div class="reader-dock">
      <slot v-if="!dragging" />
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
              <span v-if="!thumbnail && (failedPage === previewPage || batch?.has(previewPage))" class="text-[14px]">{{
                t("reader.thumbnails.missing")
              }}</span>
              <ThumbnailTile v-else :thumb="thumbnail" fill />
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
      </div>
    </div>
  </div>
</template>
