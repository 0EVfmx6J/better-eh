import { readLocalLink, resolveHttpUrl } from "@better-eh/core";

/**
 * 读取字符串中的第一个数字，支持千分位，缺失时返回零。
 *
 * @param value 原站或浏览器提供的原始字段值。
 * @return 第一个数字的数值，找不到时返回零。
 */
export const numeric = (value: string) => Number(value.match(/\d[\d,]*/)?.[0].replace(/,/g, "")) || 0;
/**
 * 从元素样式的背景图片属性中提取地址。
 *
 * @param style 浏览器提供的元素样式声明。
 * @return 背景图地址，样式不包含背景图片时返回空值。
 */
export const background = (style: CSSStyleDeclaration | undefined) =>
  style?.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];

/**
 * 读取同源链接，并排除链接指回当前页的情况。
 *
 * @param element 要读取或检查的 DOM 元素。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 与当前页面不同的同源地址，否则返回空值。
 */
export function link(element: Element | null | undefined, base: URL): string | undefined {
  const target = readLocalLink(element, base);
  if (target && target.href !== base.href) {
    return target.href;
  }
}

/**
 * 优先读取懒加载图址；容器元素则查找内部的图片。
 *
 * @param element 要读取或检查的 DOM 元素。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 找到的图片资源地址，未识别时返回空值。
 */
export function image(element: Element, base: URL): string | undefined {
  const img = element.matches("img") ? element : element.querySelector("img[data-src], img");
  return resolveHttpUrl(img?.getAttribute("data-src") || img?.getAttribute("src"), base)?.href;
}
