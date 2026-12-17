import type { z } from "zod";
import type { syncRequestSchema } from "../dto/sync-request.ts";

/**
 * 经过校验的同步请求。
 */
export type SyncRequest = z.infer<typeof syncRequestSchema>;
