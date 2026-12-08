import type { Page } from "../utils/types/navigation-history";

/**
 * 根据页面模型定位文件路由。
 *
 * @param page 已解析的站点或本地页面。
 * @return 内存路由中的页面路径。
 */
export function pagePath(page: Page): string {
  return page.kind === "library" ? `/library/${page.section}` : `/${page.kind}`;
}
