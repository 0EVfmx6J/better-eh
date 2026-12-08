import type { InjectionKey } from "vue";
import type { PageContent } from "./types/page-content";

/**
 * 向文件路由提供当前增强视图的页面状态。
 */
export const pageContentKey: InjectionKey<PageContent> = Symbol("page content");
