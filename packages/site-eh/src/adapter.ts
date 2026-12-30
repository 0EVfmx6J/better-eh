import type { SiteAdapter } from "@better-eh/core";
import { catalogTimeUrl, parseCatalog } from "./catalog";
import { parseGallery } from "./gallery";
import { ehNavigation, ehPageCacheGroup, isNativePage } from "./navigation";
import { parseReader } from "./reader";
import { loadTagDirectory, starterTags } from "./tag-directory";
import { parseTags } from "./tags";
import {
  canonicalGalleryUrl,
  galleryPath,
  galleryThumbnailPageUrl,
  readerPath,
  searchFilters,
  searchUrl,
} from "./urls";

/**
 * 把 E-Hentai 和 ExHentai 的页面转换成 Better EH 使用的结构。
 */
export const ehAdapter: SiteAdapter = {
  name: "E-Hentai",
  ipBanSeconds(text) {
    const duration = text.toLowerCase().split("the ban expires in ")[1];
    if (!duration) {
      return;
    }
    const units = { day: 86400, hour: 3600, minute: 60, second: 1 };
    let seconds = 0;
    // 仅连续读取紧跟在到期提示后的时长，忽略后文中的其他数字。
    const parts = duration.matchAll(/(\d+)\s+(day|hour|minute|second)s?\b[,\s]*(?:and\s+)?/gy);
    for (const [, amount, unit] of parts) {
      seconds += Number(amount) * units[unit as keyof typeof units];
    }
    return seconds || undefined;
  },
  home: (url) => new URL("/", url).href,
  pageCacheGroup: ehPageCacheGroup,
  canonicalGalleryUrl,
  galleryThumbnailPageUrl,
  navigation: ehNavigation,
  loadTagDirectory,
  starterTags,
  search: searchUrl,
  catalogTimeUrl,
  searchFilters,
  optionalTags: true,
  uploaderSearch(url, uploader) {
    if (/"/.test(uploader)) {
      return undefined;
    }
    const searchTerm = /\s/.test(uploader) ? `uploader:"${uploader}"` : `uploader:${uploader}`;
    return { label: uploader, searchTerm, href: searchUrl(url, searchTerm) };
  },
  parse(doc, url) {
    if (url.pathname.replace(/\/$/, "") === "/mytags") {
      return parseTags(doc, url);
    }
    if (isNativePage(url)) {
      return undefined;
    }
    if (galleryPath.test(url.pathname)) {
      return parseGallery(doc, url);
    }
    if (readerPath.test(url.pathname)) {
      return parseReader(doc, url);
    }
    return parseCatalog(doc, url);
  },
};
