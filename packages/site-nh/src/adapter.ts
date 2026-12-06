import type { SiteAdapter } from "@better-eh/core";
import { parseCatalog } from "./catalog";
import { galleryCommentsUrl, parseCommentsResponse } from "./comments";
import { positiveInteger } from "./dom";
import { galleryFavoriteAction } from "./favorite";
import { parseGallery } from "./gallery";
import { nhNavigation, nhPageCacheGroup } from "./navigation";
import { parseReader } from "./reader";
import { completeTags } from "./tag-completion";
import { loadTagDirectory } from "./tag-directory";
import { canonicalGalleryUrl, galleryPath, readerPageUrl, readerPath, searchUrl } from "./urls";

/**
 * 把 nHentai 的页面和评论接口接入 Better EH。
 */
export const nhAdapter: SiteAdapter = {
  name: "nh",
  home: (url) => new URL("/", url).href,
  pageCacheGroup: nhPageCacheGroup,
  canonicalGalleryUrl,
  readerPageUrl,
  navigation: nhNavigation,
  search(url, query) {
    return query ? searchUrl(url, query) : nhAdapter.home(url);
  },
  completeTags,
  parseCommentsResponse,
  galleryCommentsUrl,
  restoreGalleryFavorite(url, saved) {
    const id = galleryPath.exec(url.pathname)?.[1];
    return id ? galleryFavoriteAction(url, id, saved) : undefined;
  },
  loadTagDirectory,
  parse(doc, url) {
    const reader = readerPath.exec(url.pathname);
    if (reader?.[1]) {
      return parseReader(doc, url, reader[1], positiveInteger(reader[2]));
    }
    const id = galleryPath.exec(url.pathname)?.[1];
    if (id) {
      return parseGallery(doc, url, id);
    }
    return parseCatalog(doc, url);
  },
};
