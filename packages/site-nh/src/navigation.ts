import { catalogCacheGroup, type PageCacheGroup, type SiteNavigationItem } from "@better-eh/core";
import { siteLabels } from "@better-eh/core/messages";
import { favoritesPath, galleryPath, galleryUrl, readerPath } from "./urls";

/**
 * 按 nHentai 画廊或列表查询为页面缓存分组。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 当前 nHentai 页面所属的缓存分组。
 */
export function nhPageCacheGroup(url: URL): PageCacheGroup {
  const reader = readerPath.exec(url.pathname)?.[1];
  if (reader) {
    return { kind: "reader", key: galleryUrl(url, reader) };
  }
  const gallery = galleryPath.exec(url.pathname)?.[1];
  if (gallery) {
    return { kind: "gallery", key: galleryUrl(url, gallery) };
  }
  return catalogCacheGroup(url, ["page"]);
}

/**
 * 生成 nHentai 的首页、收藏夹和原站标签目录入口。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 可以显示在 nHentai 菜单里的入口列表。
 */
export function nhNavigation(url: URL): SiteNavigationItem[] {
  return [
    { id: "home", label: siteLabels["site.menu.home"], href: new URL("/", url).href },
    { id: "favorites", label: siteLabels["site.menu.favorites"], href: new URL(favoritesPath, url).href },
    { id: "tags", label: siteLabels["site.menu.tagDirectory"], href: new URL("/tags/", url).href, native: true },
  ];
}
