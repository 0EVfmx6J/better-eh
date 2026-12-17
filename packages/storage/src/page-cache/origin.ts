import { delay } from "es-toolkit";
import { t } from "@better-eh/core/messages";
import { isRateLimited } from "./isRateLimited";

const rateLimitDelay = 60_000;

// 影响整个站点的访问限制需要中止批量下载。
export class SiteAccessError extends Error {}

/**
 * 读取同源页面，并按站点限制控制请求间隔。
 *
 * @param initiallyRateLimited 首屏是否已收到原站限流响应。
 * @return 读取页面或评论的原站请求方法。
 */
export function createPageOrigin(initiallyRateLimited: boolean) {
  let availableAt = Date.now() + 900;
  let blockedUntil = initiallyRateLimited ? Date.now() + rateLimitDelay : 0;

  return async function read<T>(
    url: URL,
    signal: AbortSignal,
    refresh: boolean,
    parse: (body: string, finalUrl: URL) => T,
  ): Promise<T> {
    if (signal.aborted) {
      throw signal.reason;
    }
    if (blockedUntil > Date.now()) {
      throw new SiteAccessError(t("site.access.rateLimit"));
    }
    const wait = availableAt - Date.now();
    if (wait > 0) {
      await delay(wait);
    }
    if (signal.aborted) {
      throw signal.reason;
    }

    try {
      const response = await fetch(url, { credentials: "same-origin", signal, cache: refresh ? "reload" : "default" });
      const body = await response.text();
      // 有些限流响应只在正文里说明原因，不能只看 HTTP 状态。
      if (isRateLimited(response.status, body)) {
        const retryAfter = response.headers.get("Retry-After");
        const milliseconds =
          retryAfter && /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1000
            : Date.parse(retryAfter ?? "") - Date.now();
        blockedUntil = Date.now() + (milliseconds > 0 ? milliseconds : rateLimitDelay);
        throw new SiteAccessError(t("site.access.rateLimit"));
      }
      const finalUrl = new URL(response.url || url.href);
      if (
        response.status === 401 ||
        finalUrl.origin !== url.origin ||
        (response.redirected && /^\/login\/?$/.test(finalUrl.pathname))
      ) {
        throw new SiteAccessError(t("site.access.loginAgain"));
      }
      if (!response.ok) {
        throw new Error(t("site.access.http", { code: response.status }));
      }
      return parse(body, finalUrl);
    } finally {
      availableAt = Math.max(availableAt, Date.now() + 900);
    }
  };
}
