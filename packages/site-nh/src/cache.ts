import type { SiteCacheRules } from "@better-eh/core/cache";

const pagePath = /^\/g\/([1-9]\d{0,15})(?:\/([1-9]\d{0,8}))?\/?$/;
const imagePath = /^\/galleries\/(\d{1,16})\/(cover|thumb|\d{1,9}t?)\.(jpg|jpeg|png|gif|webp|avif)$/;

/**
 * nHentai 的画廊地址、正文页码和 CDN 图片键。
 */
export const nhCache = {
  hosts: ["nhentai.net"] as const,
  parseAddress(url) {
    const match = pagePath.exec(url.pathname);
    if (!match?.[1]) {
      return undefined;
    }
    return {
      galleryId: match[1],
      page: match[2] ? Number(match[2]) : undefined,
      batch: 1,
      fullComments: url.searchParams.get("hc") === "1",
    };
  },
  imageKey(url) {
    if (url.hostname.endsWith(".nhentai.net")) {
      const asset = imagePath.exec(url.pathname);
      if (asset) {
        return asset[1] + "-" + asset[2] + "-" + asset[3];
      }
    }
  },
} satisfies SiteCacheRules;
