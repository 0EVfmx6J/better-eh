/**
 * 匹配画廊详情路径并提取画廊编号。
 */
export const galleryPath = /^\/g\/([1-9]\d*)\/?$/;
/**
 * 匹配阅读页路径并提取画廊编号和页码。
 */
export const readerPath = /^\/g\/([1-9]\d*)\/([1-9]\d*)\/?$/;
/**
 * 列出 nHentai 标签目录的路径名称与搜索条件中的命名空间。
 */
export const tagNamespaces = [
  ["languages", "language"],
  ["categories", "category"],
  ["tags", "tag"],
  ["parodies", "parody"],
  ["characters", "character"],
  ["artists", "artist"],
  ["groups", "group"],
] as const;
/**
 * 匹配 nHentai 的标签目录链接。
 */
export const tagPath = new RegExp(`^/(${tagNamespaces.map(([, type]) => type).join("|")})/[^/]+/?$`);
/**
 * nHentai 账号收藏夹的固定路径。
 */
export const favoritesPath = "/user/favorites";

/**
 * 用画廊编号生成 nHentai 详情页地址。
 *
 * @param base 用于解析相对地址的当前页 URL。
 * @param id 画廊编号或要创建的界面元素 ID。
 * @return 对应编号的画廊详情地址。
 */
export function galleryUrl(base: URL, id: string): string {
  return new URL(`/g/${id}/`, base).href;
}

/**
 * 用画廊编号和页码生成 nHentai 阅读地址。
 *
 * @param base 用于解析相对地址的当前页 URL。
 * @param id 画廊编号或要创建的界面元素 ID。
 * @param index 从 1 开始的目标正文页码。
 * @return 指定画廊的目标阅读页地址。
 */
export function readerUrl(base: URL, id: string, index: number): string {
  return new URL(`/g/${id}/${index}/`, base).href;
}

/**
 * 按站点查询语法生成搜索结果地址。
 *
 * @param base 当前站点的页面地址。
 * @param query 要附到搜索地址上的查询文本。
 * @return 当前站点上可以直接打开的搜索地址。
 */
export function searchUrl(base: URL, query: string): string {
  const target = new URL("/search/", base);
  target.searchParams.set("q", query);
  return target.href;
}

/**
 * 把画廊地址整理成可用于比较和保存的固定形式。
 *
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 可用来比较或持久化同一画廊的地址。
 */
export function canonicalGalleryUrl(url: URL): string {
  const id = galleryPath.exec(url.pathname)?.[1];
  return id ? galleryUrl(url, id) : url.href;
}

/**
 * 从有效画廊地址生成指定页的阅读地址。
 *
 * @param gallery 用于生成链接或补齐阅读记录的画廊。
 * @param index 从 1 开始的目标正文页码。
 * @return 编号和页码合法时返回阅读地址，否则返回空值。
 */
export function readerPageUrl(gallery: URL, index: number): string | undefined {
  const id = galleryPath.exec(gallery.pathname)?.[1];
  if (id && Number.isSafeInteger(index) && index > 0) {
    return readerUrl(gallery, id, index);
  }
}
