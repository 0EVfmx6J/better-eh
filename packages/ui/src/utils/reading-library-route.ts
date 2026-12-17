import { t } from "../i18n";
import type { LibraryPage, LibrarySection } from "./types/reading-library-route";

/**
 * 本地阅读库支持的分组以及界面显示的名字。
 */
export const librarySections = {
  history: "library.section.history",
  later: "library.section.later",
} as const satisfies Record<LibrarySection, string>;

/**
 * 把阅读库分组编码进当前站点的本地路由。
 *
 * @param home 本地阅读库要挂载的站点首页地址。
 * @param section 目标本地阅读库分组。
 * @return 浏览当前站点的指定本地阅读库分组所用地址。
 * @throws 首页地址不是有效 URL 时抛出。
 */
export function libraryUrl(home: string, section: LibrarySection): string {
  const url = new URL(home, location.href);
  url.hash = "better-eh-" + section;
  return url.href;
}

/**
 * 识别指向当前站点阅读库的地址并解析分组。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @param home 本地阅读库要挂载的站点首页地址。
 * @return 识别到的本地阅读库页面，普通站点地址返回空值。
 * @throws 页面地址或首页地址不是有效 URL 时抛出。
 */
export function libraryPage(url: string, home: string): LibraryPage | undefined {
  for (const section of ["history", "later"] as const) {
    if (url === libraryUrl(home, section)) {
      return { kind: "library", section, title: t(librarySections[section]) };
    }
  }
}
