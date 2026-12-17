import type { SyncChange, SyncEnvelope, SyncResponse, SyncScope } from "@better-eh/core";
import { t } from "@better-eh/core/messages";
import { createSyncRequest, syncContentType } from "@better-eh/core/sync-crypto";

async function post(endpoint: string, body: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 10_000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": syncContentType },
      signal: abort.signal,
      body,
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401 ? t("sync.transport.pairFailed") : t("sync.transport.http", { code: response.status }),
      );
    }
    return await response.arrayBuffer();
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 创建使用独立 HPKE 请求上下文的同步连接。
 *
 * @param endpoint 同步接口的完整地址。
 * @param pairingCode 包含源站公钥和访问密钥的配对码。
 * @param site 当前站点域名。
 * @param scope 需要接收的记录范围。
 * @return 发送同步批次并解密服务端响应的方法。
 */
export function createSyncTransport(endpoint: string, pairingCode: string, site: string, scope?: SyncScope) {
  return async (cursor: number, changes: SyncChange[]): Promise<SyncResponse> => {
    const payload = { site, cursor, changes, scope };
    let result: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const request = await createSyncRequest(pairingCode, payload);
      try {
        result = await request.openResponse(new Uint8Array(await post(endpoint, request.body)));
        break;
      } catch (error) {
        const networkFailure = error instanceof Error && ["TypeError", "AbortError"].includes(error.name);
        if (attempt !== 0 || !networkFailure) {
          throw error;
        }
      }
    }
    const envelope = result as SyncEnvelope<SyncResponse> | undefined;
    const data = envelope?.data;
    if (envelope?.status === 400 || envelope?.status === 409) {
      throw new Error(t("sync.transport.rejected", { code: envelope.status }));
    }
    if (
      envelope?.status !== 200 ||
      !data ||
      !Number.isSafeInteger(data.cursor) ||
      typeof data.hasMore !== "boolean" ||
      !Array.isArray(data.records) ||
      !Array.isArray(data.outcomes)
    ) {
      throw new Error(t("sync.transport.invalidData"));
    }
    return data;
  };
}
