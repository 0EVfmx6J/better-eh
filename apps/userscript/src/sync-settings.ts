import type { SyncFeatures } from "@better-eh/core";
import type { CacheRules } from "@better-eh/core/cache";
import { createStorage } from "@better-eh/storage";
import { createServerBackup } from "@better-eh/storage/backup";
import { t, type SyncSettingsControls } from "@better-eh/ui";
import { loadOriginImage } from "./load-origin-image";
import type { SyncSettings } from "./types/sync-settings";

const storageKey = "better-eh-sync-pairing";
const defaults: SyncFeatures = {
  searchHistory: true,
  savedSearches: true,
  tagPicks: false,
  readingHistory: true,
  readingProgress: true,
  readLater: true,
  imageCache: true,
  pageCache: true,
};

function serverUrl(address: string): URL {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    throw new Error(t("sync.connection.urlRequired"));
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(t("sync.connection.httpsRequired"));
  }
  return url;
}

function syncEndpoint(address: string): string {
  const url = serverUrl(address);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/v1/sync";
  return url.href;
}

function storedEndpoint(address: string | undefined): string | undefined {
  if (typeof address === "string" && address) {
    try {
      return syncEndpoint(address);
    } catch {
      return undefined;
    }
  }
}

/**
 * 从脚本管理器读取同步配置，并提供修改配置的入口。
 *
 * @param site 当前站点域名。
 * @param cacheRules 脚本注册的页面地址及图片键规则。
 * @return 当前远程存储及可以配置同步的操作。
 */
export async function initializeSyncSettings(site: string, cacheRules: CacheRules) {
  if (typeof GM === "undefined" || typeof GM.getValue !== "function" || typeof GM.setValue !== "function") {
    return undefined;
  }
  const settings = await GM.getValue<SyncSettings | null>(storageKey, null).catch(() => null);
  const features = {
    ...defaults,
    savedSearches: settings?.features?.searchHistory ?? defaults.savedSearches,
    ...settings?.features,
  };
  const enabled = settings?.enabled ?? Boolean(settings?.server);
  const endpoint = storedEndpoint(settings?.server);
  const connection =
    settings && enabled && endpoint && typeof settings.pairingCode === "string"
      ? { endpoint, pairingCode: settings.pairingCode, site, features }
      : undefined;
  const storage = createStorage(window, connection, { loadOrigin: loadOriginImage, rules: cacheRules });

  function resolveConnection(address: string, code: string): SyncSettings {
    const server = serverUrl(address).href;
    const savedCode = endpoint === syncEndpoint(server) ? settings?.pairingCode : undefined;
    const pairingCode = code.trim() || savedCode;
    if (!pairingCode) {
      throw new Error(t("sync.connection.codeRequired"));
    }
    return { server, pairingCode };
  }
  async function verify({ server, pairingCode }: SyncSettings): Promise<void> {
    try {
      const endpoint = syncEndpoint(server);
      await createStorage(window, { endpoint, pairingCode, site, features }).checkConnection();
    } catch (error) {
      if (error instanceof Error && ["TypeError", "AbortError"].includes(error.name)) {
        throw new Error(t("sync.connection.error"), { cause: error });
      }
      throw error;
    }
  }
  const controls: SyncSettingsControls = {
    server: typeof settings?.server === "string" ? settings.server : "",
    enabled,
    features,
    backup: endpoint && settings?.pairingCode ? createServerBackup(endpoint, settings.pairingCode) : undefined,
    async check(address, code) {
      await verify(resolveConnection(address, code));
    },
    async save(address, code, active, selected) {
      const saved = address.trim() || active ? resolveConnection(address, code) : { server: "", pairingCode: "" };
      if (active && (saved.server !== settings?.server || saved.pairingCode !== settings?.pairingCode)) {
        await verify(saved);
      }
      await GM.setValue(storageKey, { ...saved, enabled: active, features: selected });
      window.location.reload();
    },
    async disconnect() {
      await GM.setValue(storageKey, { server: "", pairingCode: "", enabled: false, features });
      window.location.reload();
    },
  };
  return { storage, controls };
}
