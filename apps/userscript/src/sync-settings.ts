import { createSyncStorageAdapter } from "@better-eh/storage-sync";
import type { SyncSettingsControls } from "@better-eh/ui";
import { loadOriginImage } from "./load-origin-image";
import type { SyncSettings } from "./types/sync-settings";

const storageKey = "better-eh-sync-pairing";

function serverUrl(address: string): URL {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw new Error("请输入完整的同步服务地址，例如 https://sync.example.com。");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("请填写同步服务的 HTTPS 地址。本机测试可以使用回环 HTTP 地址。");
  }
  return url;
}

function syncEndpoint(address: string): string {
  const url = serverUrl(address);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/v1/sync";
  return url.href;
}

/**
 * 从脚本管理器读取同步配置，并提供修改配置的入口。
 *
 * @param site 当前站点域名。
 * @return 当前远程存储及可以配置同步的操作。
 */
export async function initializeSyncSettings(site: string) {
  if (typeof GM === "undefined" || typeof GM.getValue !== "function" || typeof GM.setValue !== "function") {
    return undefined;
  }
  const settings = await GM.getValue<SyncSettings | null>(storageKey, null).catch(() => null);
  const storage =
    settings && createSyncStorageAdapter(syncEndpoint(settings.server), settings.pairingCode, site, loadOriginImage);
  async function verify(address: string, code: string): Promise<SyncSettings> {
    const server = serverUrl(address).href;
    const endpoint = syncEndpoint(server);
    const savedCode = settings && endpoint === syncEndpoint(settings.server) ? settings.pairingCode : "";
    const pairingCode = code.trim() || savedCode;
    if (!pairingCode) {
      throw new Error("请粘贴该服务端导出的配对码。");
    }
    try {
      await createSyncStorageAdapter(endpoint, pairingCode, site).checkConnection();
    } catch (error) {
      if (error instanceof Error && ["TypeError", "AbortError"].includes(error.name)) {
        throw new Error("无法连接同步服务，请检查地址和网络后重试。", { cause: error });
      }
      throw error;
    }
    return { server, pairingCode };
  }
  const controls: SyncSettingsControls = {
    server: settings?.server ?? "",
    async check(address, code) {
      await verify(address, code);
    },
    async save(address, code) {
      const connection = await verify(address, code);
      await GM.setValue(storageKey, connection);
      window.location.reload();
    },
    async disconnect() {
      await GM.setValue(storageKey, null);
      window.location.reload();
    },
  };
  return { storage, controls };
}
