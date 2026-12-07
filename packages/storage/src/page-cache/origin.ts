import { delay } from "es-toolkit";

/**
 * 读取同源页面，并按站点限制控制请求间隔。
 *
 * @return 读取页面或评论的原站请求方法。
 */
export function createPageOrigin() {
  let availableAt = Date.now() + 900;
  let blockedUntil = 0;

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
      throw new Error("站点触发了访问限流，请稍后重试。");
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
      if (
        response.status === 429 ||
        /(?:temporarily banned|excessive pageloads|too many requests)/i.test(body.slice(0, 1600))
      ) {
        const retryAfter = response.headers.get("Retry-After");
        const milliseconds =
          retryAfter && /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1000
            : Date.parse(retryAfter ?? "") - Date.now();
        blockedUntil = Date.now() + (milliseconds > 0 ? milliseconds : 60_000);
        throw new Error("站点触发了访问限流，请稍后重试。");
      }
      if (!response.ok) {
        throw new Error("站点返回 HTTP " + response.status + "。");
      }
      const finalUrl = new URL(response.url || url.href);
      if (finalUrl.origin !== url.origin || (response.redirected && /^\/login\/?$/.test(finalUrl.pathname))) {
        throw new Error("请在原站完成登录后重试。");
      }
      return parse(body, finalUrl);
    } finally {
      availableAt = Math.max(availableAt, Date.now() + 900);
    }
  };
}
