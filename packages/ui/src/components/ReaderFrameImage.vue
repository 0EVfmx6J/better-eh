<script setup lang="ts">
import { watch } from "vue";
import type { ReaderFrame, ReaderImageLoader } from "@better-eh/core";
import { useCachedImage } from "../composables/useCachedImage";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  /**
   * 当前正文帧及其原站地址。
   */
  frame: ReaderFrame;
  /**
   * 可选的缓存图片加载方法。
   */
  loadImage?: ReaderImageLoader;
}>();
const emit = defineEmits<{
  /**
   * 当前图片已成功显示。
   */
  load: [event: Event];
  /**
   * 当前图片无法显示时向阅读器报告失败。
   */
  error: [event: Event];
}>();

const { source, unavailable, showPreview, load, loaded, failed } = useCachedImage();
watch(
  [() => props.frame.href, () => props.frame.image, () => props.frame.originalHref, () => props.loadImage],
  () => {
    const { frame, loadImage } = props;
    return load(frame.image, loadImage && ((signal, onOrigin) => loadImage(frame, signal, onOrigin)));
  },
  { immediate: true },
);

function imageLoaded(event: Event): void {
  loaded();
  emit("load", event);
}

function imageFailed(event: Event): void {
  failed();
  if (unavailable.value) {
    emit("error", event);
  }
}
</script>

<template>
  <slot v-if="showPreview" name="preview" />
  <img v-if="source" v-bind="$attrs" :src="source" @load="imageLoaded" @error="imageFailed" />
</template>
