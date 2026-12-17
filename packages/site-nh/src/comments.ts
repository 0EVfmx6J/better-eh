import {
  commentBody,
  linkifyComment,
  readText as text,
  type GalleryComments,
  type SiteDocument,
} from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { positiveInteger } from "./dom";
import { galleryPath } from "./urls";

const pageSize = 30;
const maxPage = 2000;
const commentSelector = ".comment[id^='comment-']";

function commentsUrl(base: URL, galleryId: string, page: number, perPage = pageSize): string {
  const target = new URL(`/api/v2/galleries/${galleryId}/comments`, base);
  target.searchParams.set("page", String(page));
  target.searchParams.set("per_page", String(perPage));
  return target.href;
}

/**
 * 为当前 nHentai 画廊生成评论接口地址，可限制每页条数。
 *
 * @param gallery 用于生成链接或补齐阅读记录的画廊。
 * @param perPage 一次评论请求要返回的最大条数。
 * @return 评论接口地址，输入不是画廊地址时返回空值。
 */
export function galleryCommentsUrl(gallery: URL, perPage?: number): string | undefined {
  const id = galleryPath.exec(gallery.pathname)?.[1];
  if (id) {
    return commentsUrl(gallery, id, 1, perPage);
  }
}

/**
 * 从原站详情读出已显示的评论和更多评论的入口。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @param galleryId 这一页评论所属的画廊编号。
 * @return 当前可读取的评论正文和后续加载入口。
 */
export function parseComments(doc: SiteDocument, base: URL, galleryId: string): GalleryComments {
  const section = doc.querySelector("#comments");
  if (!section) {
    return { items: [], moreHref: commentsUrl(base, galleryId, 1) };
  }

  const elements = Array.from(section.querySelectorAll(commentSelector));
  const items = elements.flatMap((element) => {
    const content = element.querySelector(".body");
    if (!content) {
      return [];
    }
    const body = commentBody(content, base);
    if (!body.length) {
      return [];
    }
    const time = element.querySelector("time");
    return [
      {
        id: element.id,
        body,
        author: text(element.querySelector(".username")),
        posted: text(time) || time?.getAttribute("datetime")?.slice(0, 10) || "",
      },
    ];
  });
  const pages = section.querySelectorAll(".comments-page[data-page]");
  const lastPage = pages[pages.length - 1];
  const page = positiveInteger(lastPage?.getAttribute("data-page")) || 1;
  const count = lastPage?.querySelectorAll(commentSelector).length ?? elements.length;
  const moreHref = count >= pageSize && page < maxPage ? commentsUrl(base, galleryId, page + 1) : undefined;
  return { items, moreHref, total: count < pageSize ? elements.length : undefined };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object");
}

/**
 * 校验 nHentai 评论接口的分页和条目字段，再转成正文片段。
 *
 * @param body 评论接口返回的原始正文。
 * @param url 站点解析、导航或命令对应的页面地址。
 * @return 经过校验的评论列表、总量和下一批地址。
 * @throws 响应不是有效 JSON，或页码、画廊 ID、评论数据不符合接口约定时抛出。
 */
export function parseCommentsResponse(body: string, url: URL): GalleryComments {
  const galleryId = /^\/api\/v2\/galleries\/([1-9]\d*)\/comments\/?$/.exec(url.pathname)?.[1];
  const page = positiveInteger(url.searchParams.get("page"));
  const perPage = positiveInteger(url.searchParams.get("per_page")) || pageSize;
  const payload: unknown = JSON.parse(body);
  if (
    !galleryId ||
    !page ||
    !isRecord(payload) ||
    !Array.isArray(payload.result) ||
    typeof payload.num_pages !== "number" ||
    !Number.isSafeInteger(payload.num_pages) ||
    payload.num_pages < 0
  ) {
    throw new Error(t("site.comments.format"));
  }

  const rows: unknown[] = payload.result;
  const items = rows.flatMap((row) => {
    if (
      !isRecord(row) ||
      row.gallery_id !== Number(galleryId) ||
      typeof row.id !== "number" ||
      !Number.isSafeInteger(row.id) ||
      typeof row.body !== "string" ||
      !row.body.trim()
    ) {
      return [];
    }
    const date = typeof row.post_date === "number" ? new Date(row.post_date * 1000) : undefined;
    return [
      {
        id: `comment-${row.id}`,
        author: isRecord(row.poster) && typeof row.poster.username === "string" ? row.poster.username : "",
        posted: date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "",
        body: linkifyComment(row.body.trim(), url),
      },
    ];
  });
  return {
    items,
    total:
      typeof payload.total === "number" && Number.isSafeInteger(payload.total) && payload.total >= 0
        ? payload.total
        : undefined,
    moreHref:
      rows.length && page < Math.min(payload.num_pages, maxPage)
        ? commentsUrl(url, galleryId, page + 1, perPage)
        : undefined,
  };
}
