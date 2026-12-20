import type { RateLimit } from "./types/navigation";
import type { PageCacheGroup } from "./types/site";

/**
 * 影响整个站点的访问限制会中止批量下载，导航界面可据此展示剩余时间。
 */
export class SiteAccessError extends Error {
  constructor(
    message: string,
    readonly rateLimit?: RateLimit,
  ) {
    super(message);
  }
}

/**
 * 记录是否显示原站的地址参数和浏览器历史标记。
 */
export const nativePageFlag = "better-eh-native";

/**
 * 去掉分页参数，让同一组筛选结果的各页共用缓存分组。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @param paginationParams 从分组键中排除的分页参数名称。
 * @return 当前查询内容共用的列表缓存分组。
 */
export function catalogCacheGroup(url: URL, paginationParams: readonly string[]): PageCacheGroup {
  const group = new URL(url);
  group.pathname = group.pathname.replace(/\/$/, "");
  group.hash = "";
  for (const parameter of paginationParams) {
    group.searchParams.delete(parameter);
  }
  group.searchParams.sort();
  return { kind: "catalog", key: group.href };
}
