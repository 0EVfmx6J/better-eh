<script setup lang="ts">
import { ImageOff } from "@lucide/vue";
import { useElementVisibility } from "@vueuse/core";
import { shallowRef, useTemplateRef, watch } from "vue";
import { useGalleryImage } from "../composables/useGalleryImage";

const props = defineProps<{
  /**
   * 原站封面图地址。
   */
  image: string;
  /**
   * 仅详情页的封面计入画廊缓存。
   */
  galleryHref?: string;
  /**
   * 是否在卡片即将进入视口时才加载。
   */
  lazy?: boolean;
}>();
const cover = useTemplateRef("cover");
const picture = useTemplateRef("picture");
const skeleton = useTemplateRef("skeleton");
const visible = useElementVisibility(skeleton);
const ready = shallowRef(false);
const { source, loaded, failed, unavailable } = useGalleryImage(
  () => props.image,
  cover,
  () => !props.lazy,
  undefined,
  () => props.galleryHref,
);

watch(source, () => {
  ready.value = false;
});

function settle(event: Event) {
  // 换源后，旧图片的事件不能结束当前骨架或触发缓存回填。
  if (event.currentTarget !== picture.value) {
    return;
  }
  if (event.type === "load") {
    ready.value = true;
    loaded();
  } else {
    failed();
  }
}
</script>

<template>
  <span
    ref="cover"
    class="gallery-cover relative flex size-full items-center justify-center overflow-hidden"
    :class="{ 'aspect-[4/5]': galleryHref && !ready }"
    aria-hidden="true"
  >
    <ImageOff v-if="unavailable" class="text-muted" :size="20" />
    <img
      v-else-if="source"
      ref="picture"
      :key="source"
      class="size-full object-cover"
      :class="{ 'opacity-0': !ready }"
      :src="source"
      alt=""
      :loading="lazy ? 'lazy' : 'eager'"
      decoding="async"
      @load="settle"
      @error="settle"
    />
    <span v-if="!ready && !unavailable" ref="skeleton" class="cover-skeleton" :class="{ 'is-visible': visible }" />
  </span>
</template>
