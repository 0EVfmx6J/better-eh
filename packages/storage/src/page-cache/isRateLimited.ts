import type { RateLimit, SiteAdapter } from "@better-eh/core";

/**
 * 识别原站的 HTTP 限流响应及带有限流说明的页面。
 *
 * @param status 可用时提供的原站 HTTP 状态码。
 * @param body 原站页面内容。
 * @return 状态码或页面内容表明原站限流时为真。
 */
export function isRateLimited(status: number | undefined, body: string): boolean {
  return (
    status === 429 ||
    /(?:temporarily banned|the ban expires in|excessive pageloads|too many requests)/i.test(body.slice(0, 1600))
  );
}

/**
 * 首屏和后续请求共用原站给出的期限。内部默认冷却时间只用于请求调度。
 *
 * @param adapter 当前站点的封禁提示解析规则。
 * @param status 原站 HTTP 状态码。
 * @param body 原站响应正文或首屏文本。
 * @param receivedAt 收到响应的时间戳。
 * @param retryAfter 原站给出的重试秒数或 HTTP 日期。
 * @return 限流原因和建议重试时间，正常页面返回空值。
 */
export function readRateLimit(
  adapter: SiteAdapter,
  status: number | undefined,
  body: string,
  receivedAt: number,
  retryAfter?: string | null,
): RateLimit | undefined {
  if (!isRateLimited(status, body)) {
    return;
  }
  const text = body
    .slice(0, 1600)
    .replace(/<[^>]*>|&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const seconds = adapter.ipBanSeconds?.(text);
  const hint = retryAfter?.trim() ?? "";
  const headerTime = /^\d+$/.test(hint) ? receivedAt + Number(hint) * 1000 : Date.parse(hint);
  const banTime = receivedAt + (seconds ?? 0) * 1000;
  const valid = (time: number) => time > receivedAt && Number.isFinite(new Date(time).getTime());
  const retryAt = Math.max(valid(banTime) ? banTime : 0, valid(headerTime) ? headerTime : 0);
  return { ipBanned: seconds !== undefined, retryAt: retryAt ? Math.ceil(retryAt) : undefined };
}
