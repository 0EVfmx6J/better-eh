import type { SiteCacheRules } from "@better-eh/core/cache";

const pagePath = /^\/(?:g\/([1-9]\d{0,15})\/[\w-]+|s\/[\w-]+\/([1-9]\d{0,15})-([1-9]\d{0,8}))\/?$/;
const imagePath = /^\/([a-z])\/((?:[a-z\d]+\/){0,4}[a-z0-9_-]+)\.(jpg|jpeg|png|gif|webp|avif)$/;

/**
 * E-Hentai 和 ExHentai 的画廊地址、缩略图分页和 CDN 图片键。
 */
export const ehCache = {
  hosts: ["e-hentai.org", "exhentai.org"] as const,
  parseAddress(url) {
    const match = pagePath.exec(url.pathname);
    const galleryId = match && (match[1] ?? match[2]);
    const batch = url.searchParams.get("p") ?? "0";
    if (!galleryId || !/^\d{1,8}$/.test(batch)) {
      return undefined;
    }
    return {
      galleryId,
      page: match?.[3] ? Number(match[3]) : undefined,
      batch: Number(batch) + 1,
      fullComments: url.searchParams.get("hc") === "1",
    };
  },
  imageKey(url) {
    const { hostname } = url;
    if (hostname === "ehgt.org" || hostname.endsWith(".ehgt.org") || hostname === "s.exhentai.org") {
      const asset = imagePath.exec(url.pathname);
      if (asset?.[2] && asset[2].length <= 110) {
        return asset[1] + "-" + asset[2].replaceAll("/", "_") + "-" + asset[3];
      }
    }
  },
} satisfies SiteCacheRules;
