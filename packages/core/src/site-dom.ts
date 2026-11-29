/**
 * 站点解析器接受当前文档，也接受从请求响应解析出的片段。
 */
export type SiteDocument = Document | DocumentFragment;

/**
 * 取出节点内的文本，合并连续空白；节点缺失时返回空字符串。
 *
 * @param element 要读取或检查的 DOM 元素。
 * @return 规范空白后的文字，取不到时返回空字符串。
 */
export function readText(element: Element | null | undefined): string {
  return element?.textContent?.trim().replace(/\s+/g, " ") ?? "";
}

/**
 * 基于当前页面解析地址，只接受没有内嵌账号密码的 HTTP(S) 链接。
 *
 * @param value 原站或浏览器提供的原始字段值。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 有效的 HTTP(S) 地址，格式无效或带身份信息时返回空值。
 */
export function resolveHttpUrl(value: string | null | undefined, base: URL): URL | undefined {
  if (!value?.trim()) {
    return undefined;
  }
  try {
    const url = new URL(value, base);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return url;
    }
  } catch {
    return undefined;
  }
}

/**
 * 从元素读取可以在当前站点内导航的链接。
 *
 * @param element 包含站点链接的元素，可以为空。
 * @param base 用于解析相对链接并比较同源的页面 URL。
 * @return 同源且指向实际地址的链接，其他情况返回空值。
 */
export function readLocalLink(element: Element | null | undefined, base: URL): URL | undefined {
  const href = element?.getAttribute("href")?.trim();
  if (!href || href.startsWith("#")) {
    return undefined;
  }
  const target = resolveHttpUrl(href, base);
  if (target?.origin === base.origin) {
    return target;
  }
}

/**
 * 优先取懒加载图址，找不到时再读取普通图址。
 *
 * @param image 需要读取图址的图片元素，可以为空。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 可以使用的图片地址，未声明时返回空值。
 */
export function readImageUrl(image: Element | null | undefined, base: URL): string | undefined {
  return (resolveHttpUrl(image?.getAttribute("data-src"), base) ?? resolveHttpUrl(image?.getAttribute("src"), base))
    ?.href;
}
