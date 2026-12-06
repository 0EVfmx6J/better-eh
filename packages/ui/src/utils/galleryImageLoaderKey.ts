import type { InjectionKey } from "vue";
import type { GalleryImageLoader } from "@better-eh/core";

/**
 * 将画廊图片加载能力提供给封面和缩略图组件。
 */
export const galleryImageLoaderKey: InjectionKey<GalleryImageLoader> = Symbol("gallery image loader");
