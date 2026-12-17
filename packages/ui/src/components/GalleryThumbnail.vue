<script setup lang="ts">
import { Check, Clock3, CloudUpload, Download, LoaderCircle, RotateCw } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import type { Thumbnail } from "@better-eh/core";
import type { ThumbnailCacheStatus } from "../composables/types/thumbnail-cache";
import Button from "./base/Button.vue";
import ThumbnailTile from "./ThumbnailTile.vue";

const props = defineProps<{
  /**
   * 可直接进入阅读器的缩略图。
   */
  thumb: Thumbnail;
  /**
   * 当前缓存来源的单页进度。
   */
  state?: ThumbnailCacheStatus;
  /**
   * 本机缩略图失败，与正文状态和服务器视图相互独立。
   */
  previewFailed: boolean;
  /**
   * 选中服务器后，补齐本机并按开关同步。
   */
  remote: boolean;
  /**
   * 是否允许单独处理该页。
   */
  actionable: boolean;
  /**
   * 批量选择时整张卡片用于勾选。
   */
  selecting: boolean;
  /**
   * 这一页是否在本次选择中。
   */
  selected: boolean;
}>();
const emit = defineEmits<{
  /**
   * 正常浏览时点击图片进入阅读器。
   */
  navigate: [event: MouseEvent];
  /**
   * 触发单页下载或更改当前勾选。
   */
  choose: [];
}>();
const action = computed(() => {
  const page = `第 ${props.thumb.index} 页`;
  if (props.remote) {
    return props.state?.status === "failed" ? `重试同步${page}` : `同步${page}到服务器`;
  }
  if (props.state?.status === "failed") {
    return `重试${page}${props.state.retryPreview ? "预览" : "缓存"}`;
  }
  return props.state?.status === "partial" ? `补齐${page}缓存` : `缓存${page}`;
});
const button = computed(() => props.actionable && !props.selecting);
const icon = computed(() => {
  const status = props.state?.status;
  if (status === "saving") {
    return LoaderCircle;
  }
  if (status === "queued") {
    return Clock3;
  }
  if (status === "complete") {
    return Check;
  }
  if (button.value) {
    return status === "failed" ? RotateCw : props.remote ? CloudUpload : Download;
  }
  return undefined;
});
const previewRevision = shallowRef(0);
watch(
  () => props.previewFailed,
  (failed) => {
    // 补回拼图后让已经挂载的卡片重新读取本机副本。
    if (!failed) {
      previewRevision.value++;
    }
  },
);
</script>

<template>
  <div class="thumbnail" :data-cache="state?.status" :class="{ 'is-selected': selected && actionable }">
    <a
      class="thumbnail-link"
      :href="selecting ? undefined : thumb.href"
      :aria-label="selecting ? undefined : '阅读第 ' + thumb.index + ' 页'"
      :aria-description="state?.description"
      :title="state?.description"
      @click="!selecting && emit('navigate', $event)"
    >
      <ThumbnailTile :key="previewRevision" :thumb="thumb" />
    </a>
    <component
      :is="button ? Button : 'span'"
      :appearance="button ? 'plain' : undefined"
      class="thumbnail-caption"
      :label="button ? action : undefined"
      :aria-description="state?.description"
      :title="button ? state?.description + '，点击' + action : state?.description"
      @click="button && emit('choose')"
    >
      <span class="thumbnail-number">{{ thumb.index }}</span>
      <span v-if="state" class="thumbnail-status">
        <component
          v-if="icon"
          :is="icon"
          :size="13"
          :class="{ 'animate-spin': state.status === 'saving' }"
          :stroke-width="state.status === 'complete' ? 2.5 : 2"
          aria-hidden="true"
        />
        {{ button && state.status === "failed" ? (state.retryPreview ? "重试预览" : "失败重试") : state.label }}
      </span>
      <span
        v-if="state?.steps !== undefined"
        class="thumbnail-progress"
        role="progressbar"
        :aria-label="'第 ' + thumb.index + ' 页缓存进度'"
        :aria-valuenow="state.steps"
        aria-valuemax="2"
        ><span :style="{ width: state.steps * 50 + '%' }"></span
      ></span>
    </component>
    <Button
      appearance="plain"
      v-if="selecting && actionable"
      class="thumbnail-select"
      :aria-pressed="selected"
      :label="'选择第 ' + thumb.index + ' 页'"
      :aria-description="state?.description"
      @click="emit('choose')"
    >
      <span><Check v-if="selected" :size="15" :stroke-width="3" aria-hidden="true" /></span>
    </Button>
  </div>
</template>
