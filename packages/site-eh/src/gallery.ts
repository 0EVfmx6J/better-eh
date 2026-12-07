import {
  readText as text,
  resolveHttpUrl,
  type GalleryFavorite,
  type GalleryPage,
  type PageLinks,
  type SiteDocument,
  type Thumbnail,
} from "@better-eh/core";
import { parseComments } from "./comments";
import { background, image, link, numeric } from "./dom";
import { exactTagTerm } from "./tag-directory";
import { galleryPath, searchUrl } from "./urls";

function thumbnail(anchor: HTMLAnchorElement, base: URL): Thumbnail | undefined {
  const href = link(anchor, base);
  if (!href) {
    return undefined;
  }
  const index = numeric(new URL(href).pathname.split("-").at(-1) ?? "");
  const tile = anchor.querySelector<HTMLElement>("[style*='background']");
  const sprite = resolveHttpUrl(background(tile?.style), base)?.href;
  const width = numeric(tile?.style.width ?? "");
  const height = numeric(tile?.style.height ?? "");
  if (!sprite || !width || !height) {
    return { href, index, image: image(anchor, base), galleryPageHref: base.href };
  }
  const [x = "0", y = "0"] = (tile?.style.backgroundPosition || "0 0").split(" ");
  return {
    href,
    index,
    image: sprite,
    galleryPageHref: base.href,
    sprite: { width, height, x: Number.parseFloat(x) || 0, y: Number.parseFloat(y) || 0 },
  };
}

function thumbnailLinks(doc: SiteDocument, base: URL): PageLinks {
  const current = doc.querySelector(".ptt .ptds, .ptb .ptds");
  return {
    previous: link(current?.previousElementSibling?.querySelector("a"), base),
    next: link(current?.nextElementSibling?.querySelector("a"), base),
  };
}

function galleryFavorite(doc: SiteDocument, base: URL): GalleryFavorite | undefined {
  const control = doc.querySelector("#gdf #favoritelink");
  const label = text(control);
  const gid = galleryPath.exec(base.pathname)?.[1];
  const token = base.pathname.split("/")[3];
  if (!label || !gid || !token) {
    return undefined;
  }

  const target = new URL("/gallerypopups.php", base);
  target.search = new URLSearchParams({ gid, t: token, act: "addfav" }).toString();
  return { saved: !/^add to favorites$/i.test(label), href: target.href };
}

/**
 * 提取原站详情里的画廊信息、标签、缩略图和收藏状态。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @return 识别到的画廊详情，没有标题等关键数据时返回空值。
 */
export function parseGallery(doc: SiteDocument, base: URL): GalleryPage | undefined {
  const title = text(doc.querySelector("#gn")) || text(doc.querySelector("#gj"));
  if (!title) {
    return undefined;
  }
  const info = new Map(
    Array.from(doc.querySelectorAll("#gdd tr"), (row) => [
      text(row.querySelector(".gdt1")).replace(/:$/, ""),
      text(row.querySelector(".gdt2")),
    ]),
  );
  const cover = doc.querySelector<HTMLElement>("#gd1 [style*='background']");
  const coverUrl = resolveHttpUrl(background(cover?.style), base)?.href ?? (cover && image(cover, base)) ?? undefined;
  return {
    kind: "gallery",
    href: base.href,
    title,
    cover: coverUrl,
    subtitle: text(doc.querySelector("#gj")),
    category: text(doc.querySelector("#gdc .cs, #gdc .cn, #gdc")),
    pages: numeric(info.get("Length") ?? ""),
    posted: info.get("Posted") ?? "",
    uploader: text(doc.querySelector("#gdn a")),
    language: info.get("Language") ?? "",
    rating: text(doc.querySelector("#rating_label")).replace(/^Average:\s*/i, ""),
    tags: Array.from(doc.querySelectorAll("#taglist a")).flatMap((anchor) => {
      const label = text(anchor);
      if (!label) {
        return [];
      }
      const namespace = text(anchor.closest("tr")?.querySelector(".tc")).replace(/:$/, "").trim();
      const key = namespace ? namespace + ":" + label : label;
      const searchTerm = exactTagTerm(key);
      return [{ label, namespace: namespace || undefined, key, searchTerm, href: searchUrl(base, searchTerm) }];
    }),
    thumbnails: Array.from(doc.querySelectorAll<HTMLAnchorElement>("#gdt a[href*='/s/']")).flatMap(
      (anchor) => thumbnail(anchor, base) ?? [],
    ),
    comments: parseComments(doc, base),
    favorite: galleryFavorite(doc, base),
    ...thumbnailLinks(doc, base),
  };
}
