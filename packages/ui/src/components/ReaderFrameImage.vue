<script setup lang="ts">
import { shallowRef, watch } from "vue";
import type { ReaderFrame, ReaderImageLoader } from "@better-eh/core";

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

const source = shallowRef("");
const showPreview = shallowRef(false);
let cacheImage: (() => void) | undefined;
watch(
  [() => props.frame.href, () => props.frame.image, () => props.frame.originalHref, () => props.loadImage],
  (_, __, onCleanup) => {
    const { frame, loadImage } = props;
    cacheImage = undefined;
    showPreview.value = !loadImage;
    if (!loadImage) {
      source.value = frame.image;
      return;
    }
    source.value = "";
    const request = new AbortController();
    let objectUrl: string | undefined;
    onCleanup(() => {
      request.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    });
    void loadImage(frame, request.signal, () => {
      showPreview.value = true;
    })
      .catch(() => undefined)
      .then((result) => {
        if (request.signal.aborted) {
          return;
        }
        objectUrl = result && URL.createObjectURL(result.image);
        cacheImage = result?.cache;
        if (!objectUrl) {
          showPreview.value = true;
        }
        source.value = objectUrl ?? frame.image;
      });
  },
  { immediate: true },
);

function imageLoaded(event: Event): void {
  cacheImage?.();
  cacheImage = undefined;
  emit("load", event);
}

function imageFailed(event: Event): void {
  cacheImage = undefined;
  if (source.value !== props.frame.image) {
    showPreview.value = true;
    source.value = props.frame.image;
  } else {
    emit("error", event);
  }
}
</script>

<template>
  <slot v-if="showPreview" name="preview" />
  <img v-if="source" v-bind="$attrs" :src="source" @load="imageLoaded" @error="imageFailed" />
</template>
