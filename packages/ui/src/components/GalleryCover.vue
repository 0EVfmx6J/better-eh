<script setup lang="ts">
import { useTemplateRef } from "vue";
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
const cover = useTemplateRef<HTMLImageElement>("cover");
const { source, loaded, failed } = useGalleryImage(
  () => props.image,
  cover,
  () => !props.lazy,
  undefined,
  () => props.galleryHref,
);
</script>

<template>
  <img
    ref="cover"
    :src="source"
    alt=""
    :loading="lazy ? 'lazy' : 'eager'"
    decoding="async"
    @load="loaded"
    @error="failed"
  />
</template>
