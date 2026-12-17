import type { SearchFilters } from "@better-eh/core";

/**
 * 匹配画廊详情路径并提取画廊编号。
 */
export const galleryPath = /^\/g\/(\d+)\/[^/]+\/?$/;
/**
 * 匹配阅读页路径并提取画廊编号和页码。
 */
export const readerPath = /^\/s\/[^/]+\/(\d+)-(\d+)\/?$/;
/**
 * EH 用来忽略标签、上传者和语言过滤的查询参数。
 */
export const defaultFilterParams = ["f_sft", "f_sfu", "f_sfl"] as const;

/**
 * 把画廊地址整理成可用于比较和保存的固定形式。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 可用来比较或持久化同一画廊的地址。
 */
export function canonicalGalleryUrl(url: URL): string {
  return new URL(url.pathname.replace(/\/$/, ""), url).href;
}

/**
 * 为 EH 画廊生成指定批次的缩略图页面地址。
 *
 * @param gallery 用于生成链接或补齐阅读记录的画廊。
 * @param batch 目标缩略图批次，从零开始。
 * @return 指定批次的画廊缩略图页面地址。
 */
export function galleryThumbnailPageUrl(gallery: URL, batch: number): string {
  const url = new URL(gallery);
  if (batch) {
    url.searchParams.set("p", String(batch));
  } else {
    url.searchParams.delete("p");
  }
  url.hash = "";
  return url.href;
}

const textFilters = { rating: "f_srdd", min: "f_spf", max: "f_spt", date: "seek" } as const;
const flags = {
  torrent: "f_sto",
  title: "f_sname",
  tags: "f_stags",
  description: "f_sdesc",
  language: "f_sfl",
  uploader: "f_sfu",
  excluded: "f_sft",
} as const;
const textKeys = Object.keys(textFilters) as (keyof typeof textFilters)[];
const flagKeys = Object.keys(flags) as (keyof typeof flags)[];

/**
 * 从 EH 链接恢复显式筛选条件。
 *
 * @param url 站点列表地址。
 * @return 链接携带的筛选项，缺省时沿用本机偏好。
 */
export function searchFilters(url: URL): SearchFilters | undefined {
  const params = url.searchParams;
  if (![...Object.values(textFilters), ...Object.values(flags)].some((key) => params.has(key))) {
    return;
  }
  const filters: SearchFilters = {};
  for (const key of textKeys) {
    filters[key] = params.get(textFilters[key]) ?? "";
  }
  for (const key of flagKeys) {
    filters[key] = params.get(flags[key]) === "on";
  }
  return filters;
}

/**
 * 按站点查询语法生成搜索结果地址。
 *
 * @param base 当前站点的页面地址。
 * @param query 要附到搜索地址上的查询文本。
 * @param filters 搜索面板提供的筛选项。
 * @return 当前站点上可以直接打开的搜索地址。
 */
export function searchUrl(base: URL, query: string, filters?: SearchFilters): string {
  const target = new URL("/", base);
  if (query) {
    target.searchParams.set("f_search", query);
  }
  if (filters) {
    for (const key of textKeys) {
      const value = filters[key];
      if (value) {
        target.searchParams.set(textFilters[key], String(value));
      }
    }
    for (const key of flagKeys) {
      if (filters[key]) {
        target.searchParams.set(flags[key], "on");
      }
    }
    if (base.pathname === "/" && base.searchParams.has("f_cats")) {
      target.searchParams.set("f_cats", base.searchParams.get("f_cats") ?? "");
    }
    return target.href;
  }
  for (const key of defaultFilterParams) {
    if (base.searchParams.get(key) === "on") {
      target.searchParams.set(key, "on");
    }
  }
  return target.href;
}
