import { catalogCacheGroup, type PageCacheGroup, type SiteNavigationItem } from "@better-eh/core";
import { siteLabels } from "@better-eh/core/messages";
import { galleryPath, readerPath } from "./urls";

/**
 * EH 列表分页用到、但不属于查询条件的参数。
 */
export const catalogPaginationParams = ["next", "prev", "seek", "jump", "page"];

/**
 * 按 EH 页面类型和画廊归属确定缓存分组。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 按 EH 的画廊或查询归类后的缓存键及页面类型。
 */
export function ehPageCacheGroup(url: URL): PageCacheGroup {
  const pathname = url.pathname.replace(/\/$/, "");
  const gallery = galleryPath.exec(url.pathname)?.[1];
  if (gallery) {
    return { kind: "gallery", key: new URL(pathname, url).href };
  }
  const reader = readerPath.exec(url.pathname)?.[1];
  if (reader) {
    return { kind: "reader", key: new URL("/g/" + reader, url).href };
  }
  if (pathname === "/mytags") {
    return { kind: "tags", key: new URL(pathname, url).href };
  }
  return catalogCacheGroup(url, catalogPaginationParams);
}

const sections: SiteNavigationItem[] = [
  { id: "home", label: siteLabels["site.menu.home"], href: "/" },
  { id: "watched", label: siteLabels["site.menu.watched"], href: "/watched" },
  { id: "popular", label: siteLabels["site.menu.popular"], href: "/popular" },
  { id: "torrents", label: siteLabels["site.menu.torrents"], href: "/torrents.php", native: true },
  { id: "favorites", label: siteLabels["site.menu.favorites"], href: "/favorites.php" },
  { id: "settings", label: siteLabels["site.menu.settings"], href: "/uconfig.php", native: true },
  { id: "uploads", label: siteLabels["site.menu.uploads"], href: "https://upld.e-hentai.org/manage", native: true },
  { id: "tags", label: siteLabels["site.menu.myTags"], href: "/mytags" },
];

/**
 * 生成当前 EH 域名下的站点导航入口。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 当前域名适用的站点导航入口列表。
 */
export function ehNavigation(url: URL): SiteNavigationItem[] {
  return sections.map((section) => ({ ...section, href: new URL(section.href, url).href }));
}

/**
 * 识别应继续交由原站显示的设置、种子和上传页。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 需要由原站继续处理时返回真。
 */
export function isNativePage(url: URL): boolean {
  return sections.some((section) => section.native && new URL(section.href, url).pathname === url.pathname);
}
