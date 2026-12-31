import { z } from "zod";
import { bookCheckBatchSize } from "@better-eh/core/page-cache";
import { siteHosts } from "../sites.ts";

const site = z.enum(siteHosts);
const imageKey = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,127}$/);
const pageHref = z.string().max(2048);
const cover = z.strictObject({ kind: z.literal("cover"), site, imageKey });
const thumbnail = z.strictObject({ kind: z.literal("thumbnail"), site, imageKey, pageHref });
const reader = z.strictObject({ kind: z.literal("reader"), site, pageHref });

// 缓存请求只接受原站地址与经过验证的图片标识。
export const imageCacheRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get"), resource: z.union([cover, thumbnail, reader]) }),
  z.strictObject({
    action: z.literal("put"),
    resource: z.union([cover, thumbnail, reader.extend({ imageKey })]),
    replace: z.literal(true).optional(),
  }),
]);

// 按原站地址定位详情和阅读页 JSON。
export const pageCacheRequestSchema = z.strictObject({
  action: z.enum(["get", "put"]),
  pageHref,
});

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const page = z.strictObject({ kind: z.literal("page"), pageHref });
const bookItem = z.strictObject({
  resource: z.union([
    page,
    cover.extend({ galleryHref: pageHref.optional() }),
    thumbnail.extend({ indexes: z.array(z.int().min(1).max(999_999_999)).min(1).max(4096).optional() }),
    reader,
  ]),
  digest,
  manifest: digest.optional(),
});

// 核对接口只接受资源描述与摘要，文件路径由服务器根据站点规则推导。
export const bookCheckSchema = z.strictObject({
  action: z.literal("check"),
  items: z.array(bookItem).min(1).max(bookCheckBatchSize),
});

// 查询同一配对服务中所有设备已缓存的画廊资源。
export const bookInventorySchema = z.strictObject({
  action: z.literal("inventory"),
  galleryHref: pageHref,
  scope: z.enum(["all", "pages", "images"]),
});

/**
 * 清理只能针对刚查询过的缓存版本，防止延迟到达的旧操作清掉新内容。
 */
const clearBookSchema = bookInventorySchema.extend({ action: z.literal("clear"), revision: z.uuid() });

// 保留现有客户端的逐项摘要核对协议。
export const bookRequestSchema = z.discriminatedUnion("action", [
  bookCheckSchema,
  bookInventorySchema,
  clearBookSchema,
]);
