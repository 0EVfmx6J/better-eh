import type { SavedSearch, SavedSearchRepository } from "@better-eh/core";
import { cacheDigest } from "@better-eh/core/cache";
import { t } from "@better-eh/core/messages";
import type { createSyncClient } from "./client";

const storageKey = "better-eh-groups";
type Client = ReturnType<typeof createSyncClient>;

function parseGroups(raw: string | null): SavedSearch[] {
  const groups: unknown = raw ? JSON.parse(raw) : [];
  if (
    !Array.isArray(groups) ||
    !groups.every((group) => group && typeof group.name === "string" && typeof group.query === "string")
  ) {
    throw new Error(t("search.storage.invalid"));
  }
  return groups.map(({ name, query }) => ({ name, query }));
}

function equal(a: SavedSearch[], b: SavedSearch[]) {
  return a.length === b.length && a.every((item, i) => item.name === b[i]?.name && item.query === b[i]?.query);
}

/**
 * 首次导入和两台设备同时新增同名组合时，保留两份不同的查询。
 */
function keepBoth(items: Map<string, string>, group: SavedSearch) {
  let name = group.name;
  for (let i = 2; items.has(name); i++) {
    if (items.get(name) === group.query) {
      return;
    }
    const suffix = " (" + i + ")";
    name = group.name.slice(0, 40 - suffix.length) + suffix;
  }
  items.set(name, group.query);
}

/**
 * 对照上次已同步的列表，只重放本机确实改动过的组合，避免复活其他设备删除的记录。
 */
function mergeGroups(base: SavedSearch[], local: SavedSearch[], remote: SavedSearch[]) {
  if (equal(local, base) || equal(local, remote)) {
    return remote;
  }
  if (equal(remote, base)) {
    return local;
  }
  const previous = new Map(base.map((group) => [group.name, group.query]));
  const localNames = new Set(local.map((group) => group.name));
  const items = new Map(remote.map((group) => [group.name, group.query]));
  for (const { name, query } of base) {
    if (!localNames.has(name) && items.get(name) === query) {
      items.delete(name);
    }
  }
  for (const group of local) {
    const old = previous.get(group.name);
    if (old === group.query) {
      continue;
    }
    if (old === items.get(group.name)) {
      items.set(group.name, group.query);
    } else {
      keepBoth(items, group);
    }
  }
  const retained = base.filter((group) => localNames.has(group.name));
  const reordered = retained.some((group, index) => group.name !== local[index]?.name);
  const order = reordered ? new Set([...localNames, ...items.keys()]) : items.keys();
  return Array.from(order).flatMap((name) => {
    const query = items.get(name);
    return query === undefined ? [] : [{ name, query }];
  });
}

function remoteGroups(client: Client) {
  const record = client.records["saved-searches"].get("groups");
  const groups = record?.entry && "groups" in record.entry ? record.entry.groups : [];
  return { groups, revision: record?.revision ?? 0 };
}

function createGroupSync(browser: Window, client: Client, key: Promise<string>, read: () => SavedSearch[]) {
  async function reconcile() {
    await client.run();
    const baseline = storageKey + ":" + (await key);
    if (!client.supportsSavedSearches) {
      throw new Error(t("search.storage.upgrade"));
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const local = read();
      const remote = remoteGroups(client);
      const base = remote.revision ? parseGroups(browser.localStorage.getItem(baseline)) : [];
      const groups = mergeGroups(base, local, remote.groups);
      if (!equal(groups, remote.groups)) {
        const { results, refreshFailed } = await client.write([
          { type: "put-saved-searches", entry: { groups }, baseRevision: remote.revision },
        ]);
        if (refreshFailed || results[0] === "unknown") {
          throw new Error(t("search.storage.retry"));
        }
        if (results[0] === "conflict") {
          continue;
        }
      }
      // 请求期间仍可编辑。新操作以刚提交的本机快照为起点再次合并。
      const latest = remoteGroups(client).groups;
      const current = read();
      const next = mergeGroups(local, current, latest);
      if (!equal(next, current)) {
        browser.localStorage.setItem(storageKey, JSON.stringify(next));
      }
      browser.localStorage.setItem(baseline, JSON.stringify(latest));
      if (equal(next, latest)) {
        return;
      }
    }
    throw new Error(t("search.storage.conflict"));
  }

  return () => (browser.navigator.locks ? browser.navigator.locks.request(storageKey, reconcile) : reconcile());
}

/**
 * 继续使用原有本地组合，按配对服务分别保存合并基准。
 *
 * @param browser 当前站点所在窗口。
 * @param client 启用常用搜索的同步连接。
 * @param connection 服务地址与当前配对资料，仅用于生成本地标识。
 * @return 常用搜索的读写、订阅与同步操作。
 */
export function createSavedSearches(
  browser: Window,
  client?: Client,
  connection?: {
    /**
     * 当前服务的请求地址。
     */
    endpoint: string;
    /**
     * 区分同一地址上的不同配对服务。
     */
    pairingCode: string;
  },
): SavedSearchRepository {
  const read = () => parseGroups(browser.localStorage.getItem(storageKey));
  const refresh =
    client && connection
      ? createGroupSync(
          browser,
          client,
          cacheDigest(new TextEncoder().encode(JSON.stringify([connection.endpoint, connection.pairingCode]))),
          read,
        )
      : undefined;
  return {
    read,
    refresh,
    save(previous, next) {
      if (!equal(previous, read())) {
        throw new Error(t("search.storage.otherTab"));
      }
      browser.localStorage.setItem(storageKey, JSON.stringify(next));
    },
    subscribe(listener) {
      function changed(event: StorageEvent) {
        if (event.key === storageKey || event.key === null) {
          listener();
        }
      }
      browser.addEventListener("storage", changed);
      return () => browser.removeEventListener("storage", changed);
    },
  };
}
