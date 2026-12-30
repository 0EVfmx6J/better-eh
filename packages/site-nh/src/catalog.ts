import {
  readImageUrl as imageUrl,
  readLocalLink as localLink,
  readText as text,
  type CatalogPage,
  type GallerySummary,
  type SiteDocument,
} from "@better-eh/core";
import { siteLabels } from "@better-eh/core/messages";
import { positiveInteger } from "./dom";
import { favoritesPath, galleryPath, galleryUrl, tagPath } from "./urls";

const searchPath = /^\/search(?:\/(popular(?:-(?:today|week|month))?))?\/?$/;
const searchOrders = [
  ["recent", "date"],
  ["today", "popular-today"],
  ["week", "popular-week"],
  ["allTime", "popular"],
] as const;

function searchSort(doc: SiteDocument, base: URL): CatalogPage["searchSort"] {
  const path = searchPath.exec(base.pathname);
  if (!path) {
    return;
  }
  // 旧链接把排序写在路径里，切换时使用原站当前的 sort 参数并回到第一页。
  const active = localLink(doc.querySelector(".sort-type a.current"), base);
  const current = active?.searchParams.get("sort") ?? base.searchParams.get("sort") ?? path[1] ?? "date";
  const target = new URL(base);
  target.pathname = "/search";
  target.searchParams.delete("page");
  target.hash = "";
  return searchOrders.map(([order, sort]) => {
    target.searchParams.set("sort", sort);
    return { order, href: target.href, selected: current === sort };
  });
}

function catalogTitle(doc: SiteDocument, url: URL): string | undefined {
  const path = url.pathname.replace(/\/$/, "");
  if (path === "") {
    return siteLabels["site.catalog.title"];
  }
  if (path === favoritesPath) {
    return siteLabels["site.menu.favorites"];
  }
  if (searchPath.test(path)) {
    return siteLabels["site.catalog.results"];
  }
  const section = path.replace(/\/popular(?:-(?:today|week|month))?$/, "");
  if (tagPath.test(path) || tagPath.test(section)) {
    return text(doc.querySelector("#content h1, .index-container h1")) || siteLabels["site.catalog.tagGalleries"];
  }
}

/**
 * 优先使用 NH 卡片上的国旗标记，缺少标记时按完整的语言标签编号匹配。
 */
const languages = [
  { code: "cn", tag: "29963", label: siteLabels["site.language.chinese"] },
  { code: "jp", tag: "6346", label: siteLabels["site.language.japanese"] },
  { code: "gb", tag: "12227", label: siteLabels["site.language.english"] },
];

function languageFlag(card: Element, base: URL): GallerySummary["languageFlag"] {
  const language =
    languages.find(({ code }) => card.classList.contains("lang-" + code)) ??
    languages.find(({ tag }) => card.matches(`[data-tags~="${tag}"]`));
  if (language) {
    return { src: new URL(`/flags/${language.code}.svg`, base).href, label: language.label };
  }
}

function parseCard(card: Element, base: URL): GallerySummary | undefined {
  const anchor = card.querySelector("a.cover[href]") ?? card.querySelector("a[href^='/g/']");
  const target = localLink(anchor, base);
  const id = target && galleryPath.exec(target.pathname)?.[1];
  const caption = card.querySelector(".caption");
  const image = anchor?.querySelector("img");
  const title = text(caption) || caption?.getAttribute("title")?.trim() || image?.getAttribute("alt")?.trim();
  if (!id || !title) {
    return undefined;
  }

  const pageCount = text(card.querySelector(".page-count")).match(/^(\d[\d,]*)(?:\s+pages?)?$/i)?.[1];
  const time = card.querySelector("time");
  return {
    href: galleryUrl(base, id),
    title,
    cover: imageUrl(image, base),
    languageFlag: languageFlag(card, base),
    category: text(card.querySelector(".category")),
    pages: positiveInteger(card.getAttribute("data-num-pages")) || positiveInteger(pageCount),
    posted: time?.getAttribute("datetime") || text(time),
  };
}

function paginationLink(anchor: Element | null, base: URL): URL | undefined {
  const target = localLink(anchor, base);
  if (!target || target.pathname.replace(/\/$/, "") !== base.pathname.replace(/\/$/, "")) {
    return;
  }
  if (searchPath.test(base.pathname)) {
    // 仅带页码的相对链接也应延续当前搜索词和排序。
    for (const key of ["q", "sort"]) {
      const value = base.searchParams.get(key);
      if (value && !target.searchParams.has(key)) {
        target.searchParams.set(key, value);
      }
    }
  }
  if (target.search !== base.search) {
    return target;
  }
}

function searchJump(doc: SiteDocument, base: URL): CatalogPage["jump"] {
  if (!searchPath.test(base.pathname)) {
    return;
  }
  const page =
    positiveInteger(text(doc.querySelector(".pagination .page.current"))) ||
    positiveInteger(base.searchParams.get("page")) ||
    1;
  // 末页不再提供 last，桌面和移动端的两套分页栏也可能同时存在。
  let total = page;
  for (const anchor of doc.querySelectorAll(".pagination a.last, .pagination a.page")) {
    const link = paginationLink(anchor, base);
    if (link) {
      total = Math.max(total, positiveInteger(link.searchParams.get("page")) || positiveInteger(text(anchor)));
    }
  }
  if (total > 1) {
    return { kind: "page", page, total };
  }
}

/**
 * 将原站的画廊卡片、分类和分页链接读成列表页结构。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 能解析的画廊列表，遇到未知页面时返回空值。
 */
export function parseCatalog(doc: SiteDocument, base: URL): CatalogPage | undefined {
  const title = catalogTitle(doc, base);
  if (!title) {
    return undefined;
  }
  const home = base.pathname === "/";
  const favorites = base.pathname.replace(/\/$/, "") === favoritesPath;
  const cards = doc.querySelectorAll(".index-container .gallery, #content .gallery");
  if (!cards.length && !doc.querySelector(favorites ? "#favcontainer, .index-container" : ".index-container")) {
    if (!searchPath.test(base.pathname) || !doc.querySelector("#content .no-results")) {
      return undefined;
    }
  }
  const entries = new Map<string, GallerySummary>();
  const featured = new Map<string, GallerySummary>();
  for (const card of cards) {
    const gallery = parseCard(card, base);
    if (!gallery) {
      continue;
    }
    const group = home && card.closest(".index-popular") ? featured : entries;
    if (!group.has(gallery.href)) {
      group.set(gallery.href, gallery);
    }
  }
  if (cards.length && !entries.size && !featured.size) {
    return undefined;
  }

  const query = base.searchParams.get("q") ?? "";
  const resultSummary = text(doc.querySelector(".header-row h1")).match(/^\d[\d,]* results?$/i)?.[0];
  return {
    kind: "catalog",
    title,
    query,
    resultSummary,
    emptyMessage: favorites && !query ? siteLabels["site.catalog.emptyFavorites"] : undefined,
    featured: featured.size ? { title: siteLabels["site.catalog.trending"], items: [...featured.values()] } : undefined,
    itemsTitle: home ? siteLabels["site.catalog.latest"] : undefined,
    items: [...entries.values()],
    categories: [],
    jump: entries.size ? searchJump(doc, base) : undefined,
    searchSort: searchSort(doc, base),
    previous: paginationLink(doc.querySelector(".pagination a.previous, .pagination a[rel~='prev']"), base)?.href,
    next: paginationLink(doc.querySelector(".pagination a.next, .pagination a[rel~='next']"), base)?.href,
  };
}
