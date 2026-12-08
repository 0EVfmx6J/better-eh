import { createMemoryHistory, createRouter } from "vue-router";
import { handleHotUpdate, routes } from "vue-router/auto-routes";
import type { InitialPage, SiteAdapter } from "@better-eh/core";
import { pagePath } from "./pagePath";
import { resolveLocalPage } from "./resolveLocalPage";

/**
 * 创建增强视图的文件路由，由用户脚本现有的历史管理维护浏览器地址。
 *
 * @param adapter 当前站点使用的适配器。
 * @param page 原站解析出的首屏数据。
 * @param url 首屏对应的实际站点地址。
 * @return 从首屏页面开始的内存路由。
 */
export function createPageRouter(adapter: SiteAdapter, page: InitialPage, url: URL) {
  const history = createMemoryHistory();
  history.replace(pagePath(resolveLocalPage(adapter, url.href) ?? page));
  const router = createRouter({ history, routes });
  if (import.meta.hot) {
    handleHotUpdate(router);
  }
  return router;
}
