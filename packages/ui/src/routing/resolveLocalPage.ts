import type { SiteAdapter } from "@better-eh/core";
import { t } from "../i18n";
import { libraryPage } from "../utils/reading-library-route";
import { syncSettingsUrl } from "../utils/sync-settings-route";
import type { Page } from "../utils/types/navigation-history";

/**
 * 识别挂在站点首页地址上的增强视图页面。
 *
 * @param adapter 提供当前站点首页地址的适配器。
 * @param href 要识别的浏览器地址。
 * @return 识别到的本地页面，站点页面返回空值。
 * @throws 地址无效时抛出。
 */
export function resolveLocalPage(adapter: SiteAdapter, href: string): Page | undefined {
  const home = adapter.home(new URL(href));
  if (href === new URL("#better-eh-settings", home).href) {
    return { kind: "preferences", title: t("settings.general.title") };
  }
  if (href === new URL("#better-eh-books", home).href) {
    return { kind: "books", title: t("cache.library.title") };
  }
  return href === syncSettingsUrl(home)
    ? { kind: "sync-settings", title: t("sync.settings.title") }
    : libraryPage(href, home);
}
