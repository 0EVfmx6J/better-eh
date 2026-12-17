import type { CachedPage } from "@better-eh/core";
import type { createImageSync } from "../image-cache/sync";

/**
 * 本机和服务器共用的画廊图片定位信息。
 */
export interface BookAsset {
  /**
   * 本机图片键。
   */
  key: string;
  /**
   * 按需补齐时使用的原站图址。
   */
  source: string;
  /**
   * 拼图所覆盖的正文页码。
   */
  indexes?: number[];
  /**
   * 当前图片所属的进度项。
   */
  counter: "images" | "thumbnails" | "cover";
  /**
   * 同一张缩略图拼图可覆盖多页。
   */
  count: number;
  /**
   * 同步协议使用的图片地址。
   */
  resource: Parameters<ReturnType<typeof createImageSync>["read"]>[0];
}

/**
 * 只在校验时按键读取图片字节。
 */
export type BookResource = CachedPage | BookAsset;
