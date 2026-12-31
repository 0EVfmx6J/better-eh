<script setup lang="ts">
import { Image } from "@lucide/vue";
import { useElementVisibility } from "@vueuse/core";
import { shallowRef, useTemplateRef, watch } from "vue";
import { useReadingLibraryStore } from "../stores/reading-library";
import Skeleton from "./base/Skeleton.vue";
import GalleryCover from "./GalleryCover.vue";

const props = defineProps<{
  /**
   * 缺少封面的稍后阅读记录所对应的画廊地址。
   */
  href: string;
}>();
const library = useReadingLibraryStore();
const target = useTemplateRef("target");
const visible = useElementVisibility(target);
const cover = shallowRef<string>();
const failed = shallowRef(false);

// 仅修复展示，不重新添加书签，以免改变原保存时间和同步顺序。
watch([() => props.href, visible], async ([href, shown], [previous], onCleanup) => {
  if (href !== previous) {
    cover.value = undefined;
    failed.value = false;
  }
  if (!shown || cover.value || failed.value) {
    return;
  }
  const request = new AbortController();
  onCleanup(() => request.abort());
  const url = await library.resolveCover(href, request.signal);
  if (!request.signal.aborted) {
    cover.value = url;
    failed.value = !url;
  }
});
</script>

<template>
  <span ref="target" class="relative flex size-full items-center justify-center" aria-hidden="true">
    <GalleryCover v-if="cover" :image="cover" />
    <Image v-else-if="failed" :size="24" class="muted" />
    <Skeleton v-else />
  </span>
</template>
