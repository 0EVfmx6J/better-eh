import type { GallerySummary, ReadingGallery, SyncDevice } from "@better-eh/core";

/**
 * 画廊目录和阅读库卡片展示的公共字段。
 */
export type GalleryCardItem = ReadingGallery &
  Partial<
    Pick<GallerySummary, "languageFlag" | "category" | "posted" | "highlightedTags" | "stars" | "starOpacity">
  > & {
    /**
     * 阅读库记录时间。
     */
    recordedAt?: number;
    /**
     * 旧版稍后阅读记录缺少封面时，仅在卡片可见后读取详情。
     */
    recoverCover?: boolean;
    /**
     * 可继续阅读的页码。
     */
    progressIndex?: number;
    /**
     * 关注列表本次新增。
     */
    fresh?: boolean;
    /**
     * 上次产生阅读库记录的设备。
     */
    sourceDevice?: SyncDevice;
  };
