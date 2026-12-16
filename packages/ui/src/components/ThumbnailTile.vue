<script setup lang="ts">
import { ImageOff } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { computed, useTemplateRef } from "vue";
import type { Thumbnail } from "@better-eh/core";
import { useGalleryImage } from "../composables/useGalleryImage";

const props = defineProps<{
  /**
   * 要渲染的阅读页缩略图数据。
   */
  thumb: Thumbnail;
  /**
   * 缩略图是否铺满可用的容器。
   */
  fill?: boolean;
}>();
const tile = useTemplateRef("tile");
const { width, height } = useElementSize(tile);
const { source, loaded, failed, unavailable } = useGalleryImage(
  () => props.thumb.image,
  tile,
  () => Boolean(props.fill),
  () => props.thumb.galleryPageHref,
);
const crop = computed(() => {
  const sprite = props.thumb.sprite;
  if (!sprite) {
    return undefined;
  }
  const scale = Math.min(width.value / sprite.width, height.value / sprite.height);
  return {
    width: sprite.width + "px",
    height: sprite.height + "px",
    left: (width.value - sprite.width * scale) / 2 + "px",
    top: (height.value - sprite.height * scale) / 2 + "px",
    transform: "scale(" + scale + ")",
  };
});
</script>

<template>
  <div
    ref="tile"
    class="thumbnail-image relative overflow-hidden bg-panel"
    :class="fill ? 'size-full' : 'aspect-[4/5]'"
  >
    <span v-if="unavailable && !fill" class="muted grid h-full place-items-center" aria-hidden="true">
      <ImageOff :size="18" />
    </span>
    <span v-else-if="crop" class="thumbnail-sprite absolute origin-top-left overflow-hidden" :style="crop">
      <img
        v-if="source && thumb.sprite"
        class="absolute max-w-none"
        :src="source"
        :style="{ left: thumb.sprite.x + 'px', top: thumb.sprite.y + 'px' }"
        alt=""
        decoding="async"
        @load="loaded"
        @error="failed"
      />
    </span>
    <img
      class="size-full object-contain"
      v-else-if="thumb.image"
      :src="source"
      alt=""
      :loading="fill ? 'eager' : 'lazy'"
      decoding="async"
      @load="loaded"
      @error="failed"
    />
    <span v-else class="muted grid h-full place-items-center">{{ thumb.index }}</span>
  </div>
</template>
