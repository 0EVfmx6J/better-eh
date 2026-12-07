import { createCacheRules } from "@better-eh/core/cache";
import { ehCache } from "@better-eh/site-eh/cache";
import { nhCache } from "@better-eh/site-nh/cache";

/**
 * 同步接口支持的原站域名。
 */
export const siteHosts = [...ehCache.hosts, ...nhCache.hosts] as const;

/**
 * 用站点包的规则定位同步缓存。
 */
export const cacheRules = createCacheRules([ehCache, nhCache]);
