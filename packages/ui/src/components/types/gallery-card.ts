import type { GallerySummary, ReadingGallery, SyncDevice } from "@better-eh/core";

/**
 * 画廊目录和阅读库卡片展示的公共字段。
 */
export type GalleryCardItem = ReadingGallery & {
  // 原站提供的卡片语言标记。
  languageFlag?: GallerySummary["languageFlag"];
  // 原站分类。
  category?: string;
  // 原站发布日期。
  posted?: string;
  // 阅读库记录时间。
  recordedAt?: number;
  // 可继续阅读的页码。
  progressIndex?: number;
  // 上次产生阅读库记录的设备。
  sourceDevice?: SyncDevice;
};
