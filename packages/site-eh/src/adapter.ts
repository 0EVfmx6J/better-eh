import type { SiteAdapter } from "@better-eh/core";
import { parseCatalog } from "./catalog";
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
  home: (url) => new URL("/", url).href,
  pageCacheGroup: ehPageCacheGroup,
  canonicalGalleryUrl,
  galleryThumbnailPageUrl,
  navigation: ehNavigation,
  loadTagDirectory,
  starterTags,
  search: searchUrl,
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
