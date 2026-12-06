import { createSyncRequest } from "@better-eh/core/sync-crypto";

/**
 * 将原站资源标识转换成同步服务可用的缓存键。
 *
 * @param value 客户端生成的资源标识。
 * @return SHA-256 十六进制摘要。
 */
export async function cacheKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * 创建对单个缓存接口的加密连接。
 *
 * @param url 读写缓存的完整接口地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @param contentType 接口使用的密文类型。
 * @return 带取消和超时的加密请求方法。
 */
export function createCacheTransport(url: URL, pairingCode: string, contentType: string) {
  let available = true;
  return async (payload: object, timeoutMs: number, signal?: AbortSignal, bytes?: Uint8Array) => {
    if (!available) {
      return undefined;
    }
    signal?.throwIfAborted();
    const request = await createSyncRequest(pairingCode, payload, bytes);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeout = setTimeout(abort, timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    try {
      signal?.throwIfAborted();
      const response = await fetch(url, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": contentType },
        body: request.body,
        signal: controller.signal,
      });
      if (response.status === 404) {
        available = false;
      }
      if (response.ok) {
        return await request.openResponseWithBytes(new Uint8Array(await response.arrayBuffer()));
      }
    } finally {
      signal?.removeEventListener("abort", abort);
      clearTimeout(timeout);
    }
  };
}
