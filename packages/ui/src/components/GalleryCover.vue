<script setup lang="ts">
import { ImageOff } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useGalleryImage } from "../composables/useGalleryImage";
import Skeleton from "./base/Skeleton.vue";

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
const { source, ready, unavailable, settle } = useGalleryImage(
  () => props.image,
  cover,
  () => !props.lazy,
  undefined,
  () => props.galleryHref,
);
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
    <Skeleton v-if="!ready && !unavailable" />
  </span>
</template>
