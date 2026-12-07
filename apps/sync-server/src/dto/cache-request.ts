import { z } from "zod";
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
