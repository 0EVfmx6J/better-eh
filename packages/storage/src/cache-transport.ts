import { createSyncRequest } from "@better-eh/core/sync-crypto";

/**
 * 创建对单个缓存接口的加密连接。
 *
 * @param url 读写缓存的完整接口地址。
 * @param pairingCode 部署者分发给设备的配对码。
 * @param contentType 接口使用的密文类型。
 * @param rememberMissing 自动回填遇到缺失的接口时是否在本次会话中停止访问。
 * @return 带取消和超时的加密请求方法。
 */
export function createCacheTransport(url: URL, pairingCode: string, contentType: string, rememberMissing = true) {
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
      if (rememberMissing && response.status === 404) {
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
