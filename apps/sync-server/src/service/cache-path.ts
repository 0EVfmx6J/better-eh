import type { z } from "zod";
import type { imageCacheRequestSchema } from "../dto/cache-request.ts";
import { cacheRules, siteHosts } from "../sites.ts";

type ImageResource = z.infer<typeof imageCacheRequestSchema>["resource"];

/**
 * 根据图片资源生成逻辑键和文件名，不从请求接受磁盘路径。
 *
 * @param resource 已校验的图片资源。
 * @return 图片的缓存键和不含扩展名的相对路径。
 */
export function imageCachePath(resource: ImageResource) {
  if (resource.kind === "cover") {
    const stem = resource.site + "/cover/" + resource.imageKey;
    return { key: stem, stem };
  }
  const address = cacheRules.address(resource.pageHref);
  if (!address || address.site !== resource.site) {
    return undefined;
  }
  const gallery = address.site + "/gallery/" + address.galleryId;
  if (resource.kind === "thumbnail" && !address.page) {
    const stem = gallery + "/thumbnails/" + address.batch + "/" + resource.imageKey;
    return { key: stem, stem };
  }
  if (resource.kind === "reader" && address.page) {
    const folder = gallery + "/reader/" + address.page;
    return { key: folder + "/image", stem: "imageKey" in resource ? folder + "/" + resource.imageKey : undefined };
  }
}

/**
 * 根据详情地址或阅读页地址生成页面缓存路径。
 *
 * @param href 原站页面地址。
 * @return 页面快照路径和首批缩略图清单路径。
 */
export function pageCachePath(href: string) {
  const address = cacheRules.address(href);
  if (!address) {
    return undefined;
  }
  const gallery = address.site + "/gallery/" + address.galleryId;
  if (address.page) {
    return { address, name: gallery + "/reader/" + address.page + "/page.json" };
  }
  const batch = gallery + "/thumbnails/" + address.batch;
  if (address.fullComments) {
    return { address, name: address.batch === 1 ? gallery + "/gallery-hc1.json" : batch + "/page-hc1.json" };
  }
  if (address.batch === 1) {
    return { address, name: gallery + "/gallery.json", thumbnails: batch + "/page.json" };
  }
  return { address, name: batch + "/page.json" };
}

const site = "(?:" + siteHosts.map((part) => part.replaceAll(".", "\\.")).join("|") + ")";
const id = "[1-9]\\d{0,15}";
const index = "[1-9]\\d{0,8}";
const file = "[a-z0-9][a-z0-9_-]{0,127}\\.(?:jpg|png|gif|webp|avif)";
const gallery = site + "/gallery/" + id;
const coverFiles = new RegExp("^" + site + "/cover/" + file + "$");
const thumbnailFiles = new RegExp("^" + gallery + "/thumbnails/" + index + "/" + file + "$");
const readerFiles = new RegExp("^(" + gallery + "/reader/" + index + ")/" + file + "$");
const pageFiles = new RegExp(
  "^" + gallery + "/(?:gallery(?:-hc1)?|thumbnails/" + index + "/page(?:-hc1)?|reader/" + index + "/page)\\.json$",
);

/**
 * 从磁盘上的缓存文件恢复读取用的逻辑键。
 *
 * @param name 缓存目录内用斜杠分隔的相对路径。
 * @return 已识别文件的逻辑键。
 */
export function cacheFileKey(name: string): string | undefined {
  if (pageFiles.test(name)) {
    return name;
  }
  if (coverFiles.test(name) || thumbnailFiles.test(name)) {
    return name.slice(0, name.lastIndexOf("."));
  }
  const reader = readerFiles.exec(name);
  return reader ? reader[1] + "/image" : undefined;
}
