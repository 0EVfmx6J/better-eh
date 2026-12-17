import {
  readImageUrl as imageUrl,
  readLocalLink as localLink,
  readText as text,
  type ReaderPage,
  type SiteDocument,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { positiveInteger } from "./dom";
import { galleryPath, galleryUrl, readerPath, readerUrl } from "./urls";

/**
 * 把原站阅读页转换为正文图片、画廊标题和页码信息。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @param id 画廊编号或要创建的界面元素 ID。
 * @param index 从 1 开始的目标正文页码。
 * @return 能加载正文图的阅读页数据，图源或页码缺失时返回空值。
 */
export function parseReader(doc: SiteDocument, base: URL, id: string, index: number): ReaderPage | undefined {
  const element = doc.querySelector("#image-container img");
  const image = imageUrl(element, base);
  if (!image || !index) {
    return undefined;
  }
  const total = positiveInteger(text(doc.querySelector(".num-pages")));
  if (total && index > total) {
    return undefined;
  }

  const nextLink = localLink(doc.querySelector(".reader-bar a.next, .pagination a.next, #image-container a"), base);
  const nextRoute = nextLink && readerPath.exec(nextLink.pathname);
  const hasNext = total ? index < total : nextRoute?.[1] === id && positiveInteger(nextRoute[2]) === index + 1;
  // 阅读页 DOM 也包含「Save this search」等弹窗标题，只接受指向本画廊的标题链接。
  const heading = Array.from(doc.querySelectorAll("h1 a[href], h2 a[href]")).find((anchor) => {
    const target = localLink(anchor, base);
    return target && galleryPath.exec(target.pathname)?.[1] === id && text(anchor);
  });
  const documentTitle = text(doc.querySelector("title")).replace(
    /(?:\s+[-–—]\s+Page\s+\d+)?\s*[-|–—»]\s*nhentai(?:\.net)?$/i,
    "",
  );
  return {
    kind: "reader",
    title: text(heading) || documentTitle || t("site.reader.gallery", { id }),
    image,
    width: positiveInteger(element?.getAttribute("width")) || undefined,
    height: positiveInteger(element?.getAttribute("height")) || undefined,
    index,
    total,
    gallery: galleryUrl(base, id),
    first: readerUrl(base, id, 1),
    previous: index > 1 ? readerUrl(base, id, index - 1) : undefined,
    next: hasNext ? readerUrl(base, id, index + 1) : undefined,
  };
}
