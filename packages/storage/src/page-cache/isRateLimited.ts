/**
 * 识别原站的 HTTP 限流响应及带有限流说明的页面。
 *
 * @param status 可用时提供的原站 HTTP 状态码。
 * @param body 原站页面内容。
 * @return 状态码或页面内容表明原站限流时为真。
 */
export function isRateLimited(status: number | undefined, body: string): boolean {
  return status === 429 || /(?:temporarily banned|excessive pageloads|too many requests)/i.test(body.slice(0, 1600));
}
