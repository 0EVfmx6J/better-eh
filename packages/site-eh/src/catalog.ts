import {
  readText as text,
  type CatalogPage,
  type Category,
  type GallerySummary,
  type GalleryTag,
  type SiteAdapter,
  type SiteDocument,
} from "@better-eh/core";
import { siteLabels } from "@better-eh/core/messages";
import { image, link, numeric } from "./dom";
import { catalogPaginationParams, ehNavigation } from "./navigation";
import { defaultFilterParams } from "./urls";

function highlightedTags(row: Element): GalleryTag[] | undefined {
  const tags = new Map<string, GalleryTag>();
  for (const node of row.querySelectorAll<HTMLElement>(".gt[style], .gtw[style], .gtl[style]")) {
    // EH 用径向渐变绘制高亮，边框色与渐变中心色相同。普通标签没有高亮底色。
    const style = node.style;
    const backgroundColor = style.backgroundImage.startsWith("radial-gradient(")
      ? style.borderTopColor
      : style.backgroundColor;
    if (!backgroundColor || backgroundColor === "transparent" || backgroundColor === "rgba(0, 0, 0, 0)") {
      continue;
    }
    const label = text(node);
    const key = node.title.trim() || label;
    if (!label || tags.has(key)) {
      continue;
    }
    tags.set(key, { label, key, backgroundColor, color: style.color || undefined });
  }
  return tags.size ? [...tags.values()] : undefined;
}

function catalogRating(row: Element): Pick<GallerySummary, "stars" | "starOpacity"> {
  const { backgroundPosition, opacity } = row.querySelector<HTMLElement>(".ir, .irr, .irg, .irb")?.style ?? {};
  const position = backgroundPosition?.match(/^(-?\d+)px\s+-(1|21)px$/);
  if (!position) {
    return {};
  }
  // 评分图每格 16px，第一行从 5 星开始，第二行从 4.5 星开始。
  const offset = Number(position[1]);
  const stars = (position[2] === "21" ? 4.5 : 5) + offset / 16;
  if (offset % 16 !== 0 || stars < 0 || stars > 5) {
    return {};
  }
  // EH 根据投票数设置整排星星的透明度，直接沿用列表给出的值。
  const starOpacity = Number(opacity || 1);
  return { stars, starOpacity: starOpacity >= 0 && starOpacity <= 1 ? starOpacity : undefined };
}

function gallerySummary(row: Element, anchor: HTMLAnchorElement, base: URL): GallerySummary | undefined {
  const href = link(anchor, base);
  const title = text(anchor.querySelector(".glink") ?? anchor);
  if (!href || !title) {
    return undefined;
  }
  const coverArea = row.querySelector(".glthumb, .gl1e, .gl1t, .gl2c, .gl2m");
  const posted = text(row.querySelector("[id^='posted_'], [id^='postedpop_']"));
  const count = Array.from(row.querySelectorAll("div,span")).find((element) =>
    /^\d[\d,]* pages?$/i.test(text(element)),
  );
  return {
    href,
    title,
    posted,
    cover: coverArea ? image(coverArea, base) : image(row, base),
    category: text(row.querySelector(".cn, .cs")),
    highlightedTags: highlightedTags(row),
    ...catalogRating(row),
    pages: numeric(text(count)),
  };
}

function firstCatalogPage(base: URL): URL {
  const target = new URL(base);
  for (const key of catalogPaginationParams) {
    target.searchParams.delete(key);
  }
  target.hash = "";
  return target;
}

function timeJump(base: URL, previous?: string, next?: string): CatalogPage["jump"] {
  function cursor(href: string | undefined, key: "prev" | "next") {
    if (!href) {
      return;
    }
    const link = new URL(href);
    if (link.pathname !== base.pathname || !link.searchParams.get(key)) {
      return;
    }
    // 有些翻页链接只带游标，补上当前的查询条件，同时去掉上次跳转的参数。
    const target = firstCatalogPage(base);
    for (const [name, value] of link.searchParams) {
      if (name === key || !catalogPaginationParams.includes(name)) {
        target.searchParams.set(name, value);
      }
    }
    return target.href;
  }
  const newer = cursor(previous, "prev");
  const older = cursor(next, "next");
  if (newer || older) {
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    return { kind: "time", min: "2007-03-20", max: today.toISOString().slice(0, 10), previous: newer, next: older };
  }
}

/**
 * EH 的纯数字默认按天计，四位年份及带月份的日期用 seek 定位。
 *
 * @param jump 当前批次的日期范围和游标。
 * @param input 用户输入的日期或时间间隔。
 * @param direction 跳转到较新或较早的记录。
 * @return 跳转地址，日期、间隔或方向无效时返回空值。
 */
export const catalogTimeUrl: NonNullable<SiteAdapter["catalogTimeUrl"]> = (jump, input, direction) => {
  if (jump.kind !== "time") {
    return;
  }
  const href = jump[direction];
  if (!href) {
    return;
  }
  const target = new URL(href);
  const value = input
    .trim()
    .toLowerCase()
    .replace(/^(\d{2})-/, "20$1-");
  if (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) {
    if (value < jump.min.slice(0, value.length) || value > jump.max || !new Date(value).toJSON()?.startsWith(value)) {
      return;
    }
    target.searchParams.set("seek", value);
  } else if (/^[1-9]\d*[dwmy]?$/.test(value) && Number.isSafeInteger(parseInt(value, 10))) {
    target.searchParams.set("jump", value);
  } else {
    return;
  }
  return target.href;
};

function defaultFilters(base: URL): CatalogPage["defaultFilters"] {
  // 这一项同时切换三种站点默认过滤，直接访问带部分参数的链接仍可一键全开。
  const disabled = defaultFilterParams.every((key) => base.searchParams.get(key) === "on");
  const target = firstCatalogPage(base);
  for (const key of defaultFilterParams) {
    if (disabled) {
      target.searchParams.delete(key);
    } else {
      target.searchParams.set(key, "on");
    }
  }
  return { href: target.href, disabled };
}

function categories(doc: SiteDocument, base: URL): Category[] {
  // EH 的分类掩码记录要排除的分类。没有掩码时，点某个分类会先只显示这一类。
  const mask = numeric(base.searchParams.get("f_cats") ?? "");
  return Array.from(doc.querySelectorAll("[id^='cat_']")).flatMap((element) => {
    const bit = numeric(element.id);
    const label = text(element);
    if (!bit || !label) {
      return [];
    }
    const target = firstCatalogPage(base);
    const filter = (mask ? mask : 1023 ^ bit) ^ (mask ? bit : 0);
    if (filter && filter !== 1023) {
      target.searchParams.set("f_cats", String(filter));
    } else {
      target.searchParams.delete("f_cats");
    }
    return [{ href: target.href, label, selected: Boolean(mask && !(mask & bit)) }];
  });
}

/**
 * 将原站的画廊卡片、分类和分页链接读成列表页结构。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 能解析的画廊列表，遇到未知页面时返回空值。
 */
export function parseCatalog(doc: SiteDocument, base: URL): CatalogPage | undefined {
  if (!doc.querySelector(".itg, #f_search, .searchnav, .ip")) {
    return undefined;
  }
  const entries = new Map<string, GallerySummary>();
  for (const anchor of doc.querySelectorAll<HTMLAnchorElement>(".itg a[href*='/g/']")) {
    if (!anchor.querySelector(".glink") && !anchor.matches(".glink")) {
      continue;
    }
    const row = anchor.closest("tr, .gl1t, .gl1e, .gl1m") ?? anchor.parentElement;
    if (!row) {
      continue;
    }
    const gallery = gallerySummary(row, anchor, base);
    if (gallery) {
      entries.set(gallery.href, gallery);
    }
  }
  const query = base.searchParams.get("f_search") ?? "";
  const resultSummary = text(doc.querySelector(".searchtext")).replace(/\s*\[Disable Filters\]$/, "");
  const pathname = base.pathname.replace(/\/$/, "");
  const section = ehNavigation(base).find((item) => item.id !== "home" && new URL(item.href).pathname === pathname);
  const previous = link(doc.querySelector("a#uprev, a#dprev"), base);
  const next = link(doc.querySelector("a#unext, a#dnext"), base);
  return {
    kind: "catalog",
    watched: section?.id === "watched",
    title:
      base.pathname === "/favorites.php"
        ? siteLabels["site.menu.favorites"]
        : query
          ? siteLabels["site.catalog.results"]
          : (section?.label ?? siteLabels["site.catalog.title"]),
    query,
    resultSummary: resultSummary || undefined,
    items: [...entries.values()],
    categories: categories(doc, base),
    defaultFilters: base.pathname === "/" || section?.id === "popular" ? defaultFilters(base) : undefined,
    jump: pathname === "" || section?.id === "watched" ? timeJump(base, previous, next) : undefined,
    previous,
    next,
  };
}
