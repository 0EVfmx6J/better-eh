import { delay } from "es-toolkit";
import { SiteAccessError, type RateLimit, type SiteAdapter } from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { readRateLimit } from "./isRateLimited";

const rateLimitDelay = 60_000;

function limitError(limit: RateLimit) {
  const message = limit.retryAt
    ? t(limit.ipBanned ? "site.access.ipBanUntil" : "site.access.retryAt", {
        time: new Date(limit.retryAt).toLocaleString(),
      })
    : t("site.access.rateLimit");
  return new SiteAccessError(message, limit);
}

/**
 * 读取同源页面，并按站点限制控制请求间隔。
 *
 * @param adapter 当前站点的页面解析规则。
 * @param initialLimit 首屏收到的原站限流信息。
 * @return 读取页面或评论的原站请求方法。
 */
export function createPageOrigin(adapter: SiteAdapter, initialLimit?: RateLimit) {
  let availableAt = Date.now() + 900;
  let limit = initialLimit;
  let blockedUntil = limit?.retryAt ?? Date.now() + rateLimitDelay;

  return async function read<T>(
    url: URL,
    signal: AbortSignal,
    refresh: boolean,
    parse: (body: string, finalUrl: URL) => T,
  ): Promise<T> {
    if (signal.aborted) {
      throw signal.reason;
    }
    if (limit && blockedUntil > Date.now()) {
      throw limitError(limit);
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
      limit = readRateLimit(adapter, response.status, body, Date.now(), response.headers.get("Retry-After"));
      if (limit) {
        blockedUntil = limit.retryAt ?? Date.now() + rateLimitDelay;
        throw limitError(limit);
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
