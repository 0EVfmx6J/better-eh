import { z } from "zod";

const key = z.string().regex(/^[a-f0-9]{64}$/);

// 缓存操作、图片索引和协议内容均由 HPKE 保护。
export const imageCacheRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get"), key }),
  z.strictObject({ action: z.literal("put"), key, replace: z.literal(true).optional() }),
]);
