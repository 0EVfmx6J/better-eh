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

/**
 * 按站点查询语法生成搜索结果地址。
 *
 * @param base 当前站点的页面地址。
 * @param query 要附到搜索地址上的查询文本。
 * @return 当前站点上可以直接打开的搜索地址。
 */
export function searchUrl(base: URL, query: string): string {
  const target = new URL("/", base);
  if (query) {
    target.searchParams.set("f_search", query);
  }
  for (const key of defaultFilterParams) {
    if (base.searchParams.get(key) === "on") {
      target.searchParams.set(key, "on");
    }
  }
  return target.href;
}
